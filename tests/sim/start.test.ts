import { describe, expect, it } from 'vitest';
import {
  CONFIG,
  departureOrder,
  hasDeparted,
  nextActor,
  siteAt,
  step,
  takeTurn,
  type Action,
  type GameEvent,
  type GameState,
  type ItemType,
} from '../../src/sim/index.ts';
import { createItem, drawWeighted } from '../../src/sim/items.ts';
import { setUpGame } from '../../src/sim/game.ts';
import { createRng } from '../../src/sim/rng.ts';
import { accept, deepFreeze, patchContestant, playerOf, roundTrip } from './helpers.ts';

const HOUR = 3600;
const GAP = 300;
const SLEEP: Action = { type: 'sleep', hours: 10 };
const full = deepFreeze(setUpGame(42, { contestants: 50 }));

/** Everyone sleeps as soon as they are out, until nobody is left inside. */
function sendAllOut(start: GameState) {
  let state = start;
  const events: GameEvent[] = [];
  const turns: [id: number, time: number][] = [];
  while (state.contestants.some((c) => !hasDeparted(c, state.time)) || turns.length < 50) {
    const id = nextActor(state) as number;
    turns.push([id, state.time]);
    const result = takeTurn(state, id, SLEEP);
    state = accept(result);
    if (result.ok) events.push(...result.events);
  }
  return { state, events, turns };
}

describe('setUpGame', () => {
  it('can create only the player, who leaves at once', () => {
    const game = setUpGame(42, { contestants: 1 });
    expect(game.contestants).toHaveLength(1);
    expect(playerOf(game).departsAt).toBe(0);
    expect(nextActor(game)).toBe(0);
  });

  it('creates 50 contestants by default', () => {
    expect(setUpGame(42)).toStrictEqual(full);
  });

  it('creates as many contestants as asked, all at the base', () => {
    expect(full.contestants).toHaveLength(50);
    full.contestants.forEach((contestant, id) => {
      expect(contestant.id).toBe(id);
      expect(siteAt(full.sites, contestant.position)?.kind).toBe('base');
    });
    expect(setUpGame(42, { contestants: 50 })).toStrictEqual(full);
    expect(roundTrip(full)).toStrictEqual(full);
  });

  it('gives the same island however many contestants there are', () => {
    const one = setUpGame(42, { contestants: 1 });
    expect([one.map, one.sites, one.zones]).toEqual([full.map, full.sites, full.zones]);
  });

  it.each([0, -1, 1.5, Number.NaN])('refuses %d contestants', (contestants) => {
    expect(() => setUpGame(42, { contestants })).toThrow(RangeError);
  });
});

describe('starting bag', () => {
  it('holds a little food and one random item, all marked with the owner', () => {
    const types = new Set<string>();
    for (const { id, items } of full.contestants) {
      expect(items).toHaveLength(CONFIG.start.food + 1);
      expect(items.every(({ owner }) => owner === id)).toBe(true);
      expect(items.filter(({ kind }) => kind === 'food')).toHaveLength(CONFIG.start.food);
      types.add(items.find(({ kind }) => kind !== 'food')?.type ?? 'none');
    }
    expect(types.has('none')).toBe(false);
    expect(types.size).toBeGreaterThan(4);
  });

  it('draws items as often as their weights say', () => {
    const rng = createRng(1, 0);
    const tally = new Map<ItemType, number>();
    const tries = 20_000;
    for (let i = 0; i < tries; i++) {
      const type = drawWeighted(rng, CONFIG.items.bag);
      tally.set(type, (tally.get(type) ?? 0) + 1);
    }
    const total = CONFIG.items.bag.reduce((sum, { weight }) => sum + weight, 0);
    for (const { type, weight } of CONFIG.items.bag) {
      expect(Math.abs((tally.get(type) ?? 0) / tries - weight / total), type).toBeLessThan(0.015);
    }
    expect(() => drawWeighted(rng, [])).toThrow();
  });

  it('leaves things found on the island without an owner', () => {
    expect(full.sites.flatMap(({ items }) => items).every(({ owner }) => owner === null)).toBe(true);
    for (const type of ['pistol', 'automatic'] as const) {
      expect(createItem(type)).toEqual({ kind: 'weapon', type, shots: CONFIG.fighting.shots[type], owner: null });
    }
    expect(createItem('knife')).toEqual({ kind: 'weapon', type: 'knife', owner: null });
    expect(createItem('pot-lid').kind).toBe('weapon');
    expect(createItem('rope').kind).toBe('tool');
  });
});

describe('departures', () => {
  it('are five minutes apart in a random order', () => {
    const order = departureOrder(full);
    expect(order.map((id) => full.contestants[id]?.departsAt)).toEqual(
      Array.from({ length: 50 }, (_, place) => place * GAP),
    );
    expect(order).not.toEqual(Array.from({ length: 50 }, (_, id) => id));
  });

  it('put the player in any place', () => {
    const places = new Set<number>();
    for (let seed = 0; seed < 60; seed++) {
      places.add(playerOf(setUpGame(seed, { contestants: 5 })).departsAt / GAP);
    }
    expect([...places].sort()).toEqual([0, 1, 2, 3, 4]);
  });

  it('stop the clock for each contestant in turn, even while everyone out is busy', () => {
    // Without minds, or friends would wake each other up.
    const contestants = full.contestants.map((c) => ({ ...c, mind: null }));
    const { state, events, turns } = sendAllOut({ ...full, contestants });
    const order = departureOrder(full);
    expect(turns).toEqual(order.map((id, place) => [id, place * GAP]));
    expect(events.filter(({ type }) => type === 'departed')).toEqual(
      order.slice(1).map((contestantId) => ({ type: 'departed', contestantId })),
    );
    expect(state.time).toBeGreaterThanOrEqual(49 * GAP);
  });

  it('are exact, and nobody can act before theirs', () => {
    const [first, second] = departureOrder(full) as [number, number];
    expect(nextActor(full)).toBe(first);
    const inside = takeTurn(full, second, SLEEP);
    expect(inside).toEqual({ ok: false, state: full, reason: 'inside' });
    const contestant = full.contestants[second];
    if (!contestant) throw new Error('Missing');
    expect(hasDeparted(contestant, GAP - 1)).toBe(false);
    expect(hasDeparted(contestant, GAP)).toBe(true);
  });

  it('tell the player they are still inside', () => {
    const game = patchContestant(full, 0, { departsAt: GAP });
    expect(step(game, SLEEP)).toMatchObject({ ok: false, reason: 'inside' });
  });

  it('carry on identically from a JSON round trip', () => {
    expect(sendAllOut(roundTrip(full))).toStrictEqual(sendAllOut(full));
  });
});

describe('the base', () => {
  it('is locked', () => {
    const game = setUpGame(42, { contestants: 1 });
    expect(step(game, { type: 'enter' })).toEqual({ ok: false, state: game, reason: 'locked' });
    expect(accept(step(game, { type: 'scan' })).time).toBe(HOUR);
  });

  it('is announced on day 1, so nobody can stay', () => {
    const game = setUpGame(42, { contestants: 1 });
    let state: GameState = game;
    while (state.outcome === null) state = accept(step(state, SLEEP));
    expect(playerOf(state).death).toEqual({ cause: 'kill-zone', time: 24 * HOUR });
  });
});
