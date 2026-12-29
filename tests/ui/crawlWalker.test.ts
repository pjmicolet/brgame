import { describe, expect, it } from 'vitest';
import { Building, type PlanLink as Link, type BuildingPlan as Plan, type GridStance as Stance } from '../../src/sim/index.ts';
import { PACE, Walker } from '../../src/ui/crawl/walker.ts';

const DOOR: Link = { level: 0, x: 0, y: 1, side: 'north', kind: 'door', look: '' };
const PLAN: Plan = {
  legend: { A: 'a', B: 'b', C: 'c' },
  levels: [['BBBB', 'AAAA', 'AAAA', 'AAAA'], ['CC']],
  links: [
    DOOR,
    { level: 0, x: 3, y: 0, side: 'east', kind: 'stairs', look: '', to: { level: 1, x: 0, y: 0, facing: 'east' } },
  ],
  furniture: [{ level: 0, x: 3, y: 3, kind: 'bed' }],
  start: { level: 0, x: 0, y: 3, facing: 'north' },
};
const stance = (x: number, y: number, facing: Stance['facing'], level = 0): Stance => ({ level, x, y, facing });
const walkerAt = (start: Stance, isTaken?: () => boolean) => new Walker(new Building(PLAN), start, isTaken);
/** As a screen of 60 frames per second would. */
const run = (walker: Walker, ms: number) => {
  for (let left = ms; left > 0; left -= 16) walker.update(Math.min(16, left));
};
const tap = (walker: Walker, move: Parameters<Walker['press']>[0]) => {
  walker.press(move);
  walker.release(move);
};

describe('walking a grid', () => {
  it('takes one step for a tap, gliding there', () => {
    const walker = walkerAt(PLAN.start);
    tap(walker, 'forward');
    run(walker, PACE.step / 2);
    expect(walker.pose().y).toBeCloseTo(3, 1);
    run(walker, PACE.step * 4);
    expect(walker.stance).toEqual(stance(0, 2, 'north'));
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
    const walker = walkerAt(PLAN.start);
    tap(walker, 'forward');
    run(walker, 40);
    tap(walker, 'turn-right');
    run(walker, 1000);
    expect(walker.stance).toEqual(stance(0, 2, 'east'));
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

  it('nudges walls, furniture and people once, and stays where it is', () => {
    const cases = [walkerAt(stance(0, 3, 'west')), walkerAt(stance(3, 2, 'south')), walkerAt(stance(1, 2, 'east'), () => true)];
    for (const walker of cases) {
      const start = walker.stance;
      const rest = walker.pose();
      walker.press('forward');
      run(walker, PACE.bump / 2);
      expect(walker.pose()).not.toEqual(rest);
      run(walker, PACE.bump);
      expect(walker.isMoving).toBe(false);
      expect(walker.stance).toEqual(start);
      expect(walker.pose()).toEqual(rest);
    }
  });

  it('opens a door on the way through, which falls shut behind', () => {
    const walker = walkerAt(stance(0, 1, 'north'));
    expect(walker.opennessOf(DOOR)).toBe(0);
    tap(walker, 'forward');
    run(walker, PACE.door * 0.6);
    expect(walker.opennessOf(DOOR)).toBe(1);
    run(walker, PACE.door * 0.4 + 1);
    expect(walker.stance).toEqual(stance(0, 0, 'north'));
    run(walker, PACE.doorCloses);
    expect(walker.opennessOf(DOOR)).toBe(0);
  });

  it('goes to another floor by the stairs, but not backwards', () => {
    const walker = walkerAt(stance(3, 0, 'west'));
    tap(walker, 'back');
    run(walker, 1000);
    expect(walker.stance).toEqual(stance(3, 0, 'west'));
    const facing = walkerAt(stance(3, 0, 'east'));
    tap(facing, 'forward');
    run(facing, PACE.stairs / 2);
    expect(facing.pose().dark).toBeGreaterThan(0.9);
    run(facing, 1000);
    expect(facing.stance).toEqual(stance(0, 0, 'east', 1));
  });
});
