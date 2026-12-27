import { describe, expect, it } from 'vitest';
import {
  CONFIG,
  createContestant,
  siteAt,
  step,
  takeTurn,
  terrainAt,
  visibleSites,
  type Action,
  type Contestant,
  type GameEvent,
  type GameState,
  type Position,
  type SiteKind,
  type Terrain,
} from '../../src/sim/index.ts';
import { accept, deepFreeze, patchContestant, playerOf, roundTrip, soloGame, FOOD } from './helpers.ts';

const HOUR = 3600;
const NIGHT = 15 * HOUR;
const LIMIT = CONFIG.sleep.exhaustedAfterHours * HOUR;
const SCAN: Action = { type: 'scan' };
const SEARCH: Action = { type: 'search' };
const { stats } = createContestant(0, { x: 0, y: 0 });
const skill = (survival: number) => ({ stats: { ...stats, survival } });

const game = deepFreeze(soloGame(42));
const { width, height } = game.map;
const tiles: Position[] = Array.from({ length: width * height }, (_, i) => ({
  x: i % width,
  y: Math.floor(i / width),
}));
const gap = (a: Position, b: Position) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);

/** A run where the only sites are the given ones, and the player is on `at`. */
function setUp(
  at: Position,
  sites: [SiteKind, Position][],
  changes: Partial<Contestant> = {},
  more: Partial<GameState> = {},
): GameState {
  const state = patchContestant(game, 0, { position: at, items: [], ...changes });
  return deepFreeze({
    ...state,
    sites: sites.map(([kind, position], id) => ({ id, kind, position, items: [FOOD] })),
    ...more,
  });
}

type Event<T> = Extract<GameEvent, { type: T }>;

function act<T extends 'searched' | 'scanned'>(state: GameState, action: Action, type: T) {
  const result = step(state, action);
  const event = result.ok && result.events.find((e): e is Event<T> => e.type === type);
  if (!event) throw new Error(`No ${type} event`);
  return { state: deepFreeze(accept(result)), event };
}

/** How often something happens, in percent, over many different RNG states. */
function rate(state: GameState, test: (state: GameState) => boolean, tries = 2000): number {
  let hits = 0;
  for (let i = 0; i < tries; i++) {
    if (test({ ...state, rng: { a: i, b: i * 7919, c: i * 104729, d: 1 } })) hits++;
  }
  return (hits * 100) / tries;
}

const open = (terrain: Terrain): Position => {
  const tile = tiles.find(
    (t) => terrainAt(game.map, t) === terrain && terrainAt(game.map, { x: t.x + 1, y: t.y }) === terrain,
  );
  if (!tile) throw new Error(`No ${terrain}`);
  return tile;
};
const field = open('field');
const east = ({ x, y }: Position, by: number): Position => ({ x: x + by, y });

describe('visible sites', () => {
  it('shows lots and the base from the start, but not caches and food', () => {
    const lots = game.sites.filter(({ kind }) => kind === 'lot' || kind === 'base').map(({ id }) => id);
    expect(visibleSites(game, 0).map(({ id }) => id)).toEqual(lots);
  });

  it('adds what the contestant has found, without showing the contents', () => {
    const cache = game.sites.find(({ kind }) => kind === 'cache');
    if (!cache) throw new Error('No cache');
    const seen = visibleSites(patchContestant(game, 0, { discovered: [cache.id] }), 0);
    expect(seen).toContainEqual({ id: cache.id, kind: 'cache', position: cache.position });
    expect(seen.some((site) => 'items' in site)).toBe(false);
  });

  it('is empty for an unknown contestant', () => {
    expect(visibleSites(game, 99)).toEqual([]);
  });

  it('is separate for each contestant, NPCs included', () => {
    const start = setUp(field, [['cache', field]]);
    const two = { ...start, contestants: [playerOf(start), { ...playerOf(start), id: 1 }] };
    for (let i = 0; i < 50; i++) {
      const rng = { a: i, b: 1, c: 2, d: 3 };
      const waiting = accept(takeTurn({ ...two, rng }, 0, { type: 'rest' }));
      const state = accept(takeTurn(waiting, 1, SCAN));
      if (state.contestants[1]?.discovered.length === 0) continue;
      expect(visibleSites(state, 1)).toHaveLength(1);
      expect(visibleSites(state, 0)).toEqual([]);
      return;
    }
    throw new Error('Never found it');
  });
});

describe('scan', () => {
  const { range, findPercent } = CONFIG.scan;
  const finds = (state: GameState) => act(state, SCAN, 'scanned').event.discovered.length > 0;

  it.each<[string, number, Partial<Contestant>, number]>([
    ['by day', range, {}, 0],
    ['by night', Math.round(range * 0.6), {}, NIGHT],
    ['when exhausted', Math.round(range * 0.5), { fatigue: LIMIT }, 0],
    ['with high Survival', Math.round(range * 1.5), skill(10), 0],
    ['with low Survival', Math.round(range * 0.6), skill(1), 0],
  ])('reaches exactly as far as it should %s', (_, reach, changes, time) => {
    const at = (by: number) => setUp(field, [['cache', east(field, by)]], changes, { time });
    expect(rate(at(reach), finds, 200)).toBeGreaterThan(0);
    expect(rate(at(reach + 1), finds, 200)).toBe(0);
  });

  it('has the configured odds, scaled by perception', () => {
    const odds = (changes: Partial<Contestant>, time = 0) =>
      rate(setUp(field, [['food', field]], changes, { time }), finds);
    expect(Math.abs(odds({}) - findPercent)).toBeLessThan(4);
    expect(Math.abs(odds({}, NIGHT) - findPercent * 0.6)).toBeLessThan(4);
    expect(Math.abs(odds({ fatigue: LIMIT }) - findPercent * 0.5)).toBeLessThan(4);
    expect(Math.abs(odds(skill(10)) - findPercent * 1.5)).toBeLessThan(4);
  });

  it('remembers finds, reports them once and never reports lots', () => {
    let state = setUp(field, [['lot', field], ['cache', east(field, 1)], ['food', east(field, 2)]]);
    const reported: number[] = [];
    for (let i = 0; i < 12; i++) {
      const result = act(state, SCAN, 'scanned');
      reported.push(...result.event.discovered);
      state = result.state;
      expect(playerOf(state).discovered).toEqual(reported);
    }
    expect(reported.sort()).toEqual([1, 2]);
    expect(visibleSites(state, 0)).toHaveLength(3);
  });
});

describe('search', () => {
  const { nearbyRange, findPercent } = CONFIG.search;

  it('brings hidden sites to light only close by', () => {
    const finds = (state: GameState) => act(state, SEARCH, 'searched').event.discovered.length > 0;
    const at = (by: number) => setUp(field, [['cache', east(field, by)]]);
    expect(Math.abs(rate(at(nearbyRange), finds) - findPercent)).toBeLessThan(4);
    expect(rate(at(nearbyRange + 1), finds, 200)).toBe(0);
  });

  it('finds items at a hidden site only once the site is found', () => {
    const start = setUp(field, [['cache', field]]);
    let together = 0;
    for (let i = 0; i < 300; i++) {
      const { state, event } = act({ ...start, rng: { a: i, b: 5, c: 9, d: 1 } }, SEARCH, 'searched');
      const tookIt = state.traces['site:0'] !== undefined;
      if (event.discovered.length === 0) expect(tookIt).toBe(false);
      if (tookIt) together++;
    }
    expect(together).toBeGreaterThan(0);
  });

  it('finds less when tired or at night', () => {
    const odds = (changes: Partial<Contestant>, time = 0) =>
      rate(setUp(field, [['lot', field]], changes, { time }), (state) =>
        act(state, SEARCH, 'searched').event.found !== null);
    expect(Math.abs(odds({}) - findPercent)).toBeLessThan(4);
    expect(Math.abs(odds({}, NIGHT) - findPercent * 0.6)).toBeLessThan(4);
    expect(Math.abs(odds({ fatigue: LIMIT }) - findPercent * 0.5)).toBeLessThan(4);
  });
});

describe('foraging', () => {
  const { spotRange, recoveryHours } = CONFIG.forage;
  const findPercent = CONFIG.search.foragePercent;
  const isFood = (state: GameState) => act(state, SEARCH, 'searched').event.found?.kind === 'food';

  it.each(['forest', 'field'] as const)('finds food in a %s at odds that follow Survival', (terrain) => {
    for (const [survival, factor] of [[1, 0.6], [5, 1], [10, 1.5]] as const) {
      const odds = rate(setUp(open(terrain), [], skill(survival)), isFood);
      expect(Math.abs(odds - findPercent[terrain] * factor), `Survival ${survival}`).toBeLessThan(4);
    }
  });

  it.each(['beach', 'hill'] as const)('finds nothing on a %s', (terrain) => {
    expect(rate(setUp(open(terrain), []), isFood, 200)).toBe(0);
  });

  it('is not possible at a building', () => {
    const state = setUp(field, [['lot', field]]);
    const empty = { ...state, sites: state.sites.map((site) => ({ ...site, items: [] })) };
    expect(rate(empty, isFood, 200)).toBe(0);
  });

  it('uses up the ground around a find, for everyone, until it recovers', () => {
    let start = setUp(field, []);
    for (let a = 0; !isFood(start); a++) start = { ...start, rng: { a, b: 1, c: 2, d: 3 } };
    const { state, event } = act(start, SEARCH, 'searched');
    expect(event).toMatchObject({ found: { kind: 'food' }, pickedClean: false });
    expect(playerOf(state).items).toHaveLength(1);
    expect(state.foraged).toEqual([
      { position: field, recoversAt: state.time + recoveryHours * HOUR },
    ]);
    expect(roundTrip(state)).toStrictEqual(state);

    const near = tiles.filter((t) => terrainAt(game.map, t) === 'field');
    const edge = near.find((t) => gap(t, field) === spotRange) as Position;
    const beyond = near.find((t) => gap(t, field) === spotRange + 1) as Position;
    const clean = (position: Position, time = state.time) =>
      act({ ...patchContestant(state, 0, { position }), time }, SEARCH, 'searched').event.pickedClean;
    expect([field, edge, beyond].map((at) => clean(at))).toEqual([true, true, false]);
    // The search takes an hour, and what counts is when it ends.
    const recoversAt = state.foraged[0]?.recoversAt as number;
    expect(clean(field, recoversAt - HOUR - 1)).toBe(true);
    expect(clean(field, recoversAt - HOUR)).toBe(false);
  });

  it('leaves the ground alone when nothing was found', () => {
    let start = setUp(field, []);
    for (let a = 0; isFood(start); a++) start = { ...start, rng: { a, b: 1, c: 2, d: 3 } };
    expect(act(start, SEARCH, 'searched').state.foraged).toEqual([]);
  });

  it('forgets spots once they have recovered', () => {
    const old = { position: east(field, 40), recoversAt: HOUR };
    let start = setUp(field, [], {}, { foraged: [old] });
    for (let a = 0; !isFood(start); a++) start = { ...start, rng: { a, b: 1, c: 2, d: 3 } };
    expect(act(start, SEARCH, 'searched').state.foraged).toHaveLength(1);
  });

  it('does not give away a hidden site that the search missed', () => {
    const start = setUp(field, [['cache', field]]);
    for (let a = 0; a < 200; a++) {
      const { state, event } = act({ ...start, rng: { a, b: 1, c: 2, d: 3 } }, SEARCH, 'searched');
      if (event.discovered.length > 0) continue;
      expect(state.traces).toEqual({});
      expect(siteAt(visibleSites(state, 0), field)).toBeNull();
    }
  });
});
