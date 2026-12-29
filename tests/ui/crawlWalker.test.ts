import { describe, expect, it } from 'vitest';
import type { PlanLink as Link, GridStance as Stance } from '../../src/sim/index.ts';
import { turned } from '../../src/ui/directions.ts';
import { PACE, sideOf, Walker, type Move } from '../../src/ui/crawl/walker.ts';

const DOOR: Link = { level: 0, x: 0, y: 1, side: 'north', kind: 'door', look: '' };
const stance = (x: number, y: number, facing: Stance['facing'], level = 0): Stance => ({ level, x, y, facing });
const START = stance(1, 2, 'north');

/** Stands in for the sim, on open ground with nothing but what `meets` puts in the way. */
function walkerAt(start: Stance, meets: (to: Stance) => 'wall' | Link | null = () => null) {
  const asked: [Move, boolean][] = [];
  const walker: Walker = new Walker(start, (move, isPressed) => {
    asked.push([move, isPressed]);
    const at = walker.stance;
    if (move === 'turn-left' || move === 'turn-right') {
      walker.go(move, { ...at, facing: turned(at.facing, move === 'turn-left' ? -1 : 1) });
      return;
    }
    const side = sideOf(at.facing, move);
    const [dx, dy] = { north: [0, -1], east: [1, 0], south: [0, 1], west: [-1, 0] }[side] as [number, number];
    const to = { ...at, x: at.x + dx, y: at.y + dy };
    const met = meets(to);
    if (met === 'wall') walker.bump(move);
    else walker.go(move, to, met);
  });
  return Object.assign(walker, { asked });
}
/** As a screen of 60 frames per second would. */
const run = (walker: Walker, ms: number) => {
  for (let left = ms; left > 0; left -= 16) walker.update(Math.min(16, left));
};
const tap = (walker: Walker, move: Move) => {
  walker.press(move);
  walker.release(move);
};

describe('walking a grid', () => {
  it('takes one step for a tap, gliding there', () => {
    const walker = walkerAt(START);
    tap(walker, 'forward');
    run(walker, PACE.step / 2);
    expect(walker.pose().y).toBeCloseTo(2, 1);
    run(walker, PACE.step * 4);
    expect(walker.stance).toEqual(stance(1, 1, 'north'));
  });

  it('steps back and sideways without turning', () => {
    const walker = walkerAt(stance(1, 1, 'east'));
    tap(walker, 'right');
    run(walker, 400);
    expect(walker.stance).toEqual(stance(1, 2, 'east'));
    tap(walker, 'back');
    run(walker, 400);
    expect(walker.stance).toEqual(stance(0, 2, 'east'));
    tap(walker, 'left');
    run(walker, 400);
    expect(walker.stance).toEqual(stance(0, 1, 'east'));
  });

  it('turns by quarters, the short way round', () => {
    const walker = walkerAt(stance(1, 1, 'north'));
    tap(walker, 'turn-left');
    run(walker, PACE.turn / 2);
    expect(walker.pose().quarters).toBeCloseTo(-0.5, 1);
    run(walker, 400);
    expect(walker.stance.facing).toBe('west');
  });

  it('keeps walking evenly while a key is held, and stops when it is let go', () => {
    const walker = walkerAt(stance(0, 1, 'east'));
    walker.press('forward');
    run(walker, PACE.step * 2.5);
    expect(walker.pose().x).toBeCloseTo(3, 1);
    walker.release('forward');
    run(walker, 1000);
    expect(walker.stance).toEqual(stance(3, 1, 'east'));
  });

  it('remembers a press during a glide', () => {
    const walker = walkerAt(START);
    tap(walker, 'forward');
    run(walker, 40);
    tap(walker, 'turn-right');
    run(walker, 1000);
    expect(walker.stance).toEqual(stance(1, 1, 'east'));
  });

  it('turns only once for a slow tap, and goes on if held for longer', () => {
    const walker = walkerAt(stance(1, 1, 'north'));
    walker.press('turn-right');
    run(walker, PACE.turn + PACE.turnAgain / 2);
    expect(walker.stance.facing).toBe('east');
    expect(walker.isMoving).toBe(false);
    run(walker, PACE.turn + PACE.turnAgain);
    expect(walker.stance.facing).toBe('south');
  });

  it('says whether a key was pressed or is only held', () => {
    const walker = walkerAt(START);
    walker.press('forward');
    run(walker, PACE.step * 1.5);
    expect(walker.asked).toEqual([['forward', true], ['forward', false]]);
  });

  it('stops for good when every key is forgotten', () => {
    const walker = walkerAt(START);
    walker.press('forward');
    run(walker, 40);
    walker.letGo();
    run(walker, 1000);
    expect(walker.stance).toEqual(stance(1, 1, 'north'));
  });

  it('nudges what is in the way once, and stays where it is', () => {
    const walker = walkerAt(START, () => 'wall');
    const rest = walker.pose();
    walker.press('forward');
    run(walker, PACE.bump / 2);
    expect(walker.pose()).not.toEqual(rest);
    run(walker, PACE.bump * 3);
    expect(walker.isMoving).toBe(false);
    expect(walker.asked).toHaveLength(1);
    expect(walker.pose()).toEqual(rest);
  });

  it('opens a door on the way through, which falls shut behind', () => {
    const walker = walkerAt(stance(0, 1, 'north'), () => DOOR);
    expect(walker.opennessOf(DOOR)).toBe(0);
    tap(walker, 'forward');
    run(walker, PACE.door * 0.6);
    expect(walker.opennessOf(DOOR)).toBe(1);
    run(walker, PACE.door * 0.4 + 1);
    expect(walker.stance).toEqual(stance(0, 0, 'north'));
    run(walker, PACE.doorCloses);
    expect(walker.opennessOf(DOOR)).toBe(0);
  });

  it('goes dark on the stairs', () => {
    const stairs: Link = { level: 0, x: 3, y: 0, side: 'east', kind: 'stairs', look: '' };
    const walker = walkerAt(stance(3, 0, 'east'));
    walker.go('forward', stance(0, 0, 'east', 1), stairs);
    run(walker, PACE.stairs / 2);
    expect(walker.pose().dark).toBeGreaterThan(0.9);
    run(walker, 1000);
    expect(walker.stance).toEqual(stance(0, 0, 'east', 1));
  });

  it('is somewhere else at once after a snap', () => {
    const walker = walkerAt(START);
    tap(walker, 'forward');
    run(walker, 40);
    walker.snap(stance(4, 4, 'west'));
    expect(walker.isMoving).toBe(false);
    expect(walker.pose()).toMatchObject({ x: 4.5, y: 4.5, quarters: 3 });
  });
});
