import { describe, expect, it } from 'vitest';
import {
  CONFIG,
  createContestant,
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
import { accept, deepFreeze, patchContestant, playerOf, soloGame, FOOD } from './helpers.ts';

const HOUR = 3600;
const NIGHT = 15 * HOUR;
const LIMIT = CONFIG.sleep.exhaustedAfterHours * HOUR;
const SCAN: Action = { type: 'scan' };
const { stats } = createContestant(0, { x: 0, y: 0 });
const skill = (survival: number) => ({ stats: { ...stats, survival } });

const game = deepFreeze(soloGame(42));
const { width, height } = game.map;
const tiles: Position[] = Array.from({ length: width * height }, (_, i) => ({
  x: i % width,
  y: Math.floor(i / width),
}));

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

type Scanned = Extract<GameEvent, { type: 'scanned' }>;

function look(state: GameState) {
  const result = step(state, SCAN);
  const event = result.ok && result.events.find((e): e is Scanned => e.type === 'scanned');
  if (!event) throw new Error('No scan');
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
  it('shows lots, the base and the hospital from the start, but not caches and food', () => {
    const lots = game.sites.filter(({ kind }) => kind === 'lot' || kind === 'base' || kind === 'hospital').map(({ id }) => id);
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
  const finds = (state: GameState) => look(state).event.discovered.length > 0;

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
      const result = look(state);
      reported.push(...result.event.discovered);
      state = result.state;
      expect(playerOf(state).discovered).toEqual(reported);
    }
    expect(reported.sort()).toEqual([1, 2]);
    expect(visibleSites(state, 0)).toHaveLength(3);
  });
});
