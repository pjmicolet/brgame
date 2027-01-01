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
import { completeAction } from '../../src/sim/actions.ts';
import { copyState } from '../../src/sim/step.ts';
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
  it('shows lots and the base from the start, but nothing else', () => {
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
    const waiting = accept(takeTurn(two, 0, { type: 'rest' }));
    const state = accept(takeTurn(waiting, 1, SCAN));
    expect(visibleSites(state, 1)).toHaveLength(1);
    expect(visibleSites(state, 0)).toEqual([]);
  });
});

describe('scan', () => {
  const { max } = CONFIG.scan.noticeableFrom;
  const caches = (count: number, position: Position): [SiteKind, Position][] => Array.from({ length: count }, () => ['cache', position]);
  /** How many of many hidden sites this far away are noticed, in percent. */
  const share = (by: number, changes: Partial<Contestant> = {}, time = 0) =>
    look(setUp(field, caches(1000, east(field, by)), changes, { time })).event.discovered.length / 10;

  it.each<[string, number, Partial<Contestant>, number]>([
    ['by day', 1, {}, 0],
    ['by night', 0.6, {}, NIGHT],
    ['when exhausted', 0.5, { fatigue: LIMIT }, 0],
    ['with high Survival', 1.5, skill(10), 0],
    ['with low Survival', 0.6, skill(1), 0],
  ])('reaches exactly as far as it should %s', (_, sharpness, changes, time) => {
    expect(share(max * sharpness, changes, time)).toBeGreaterThan(0);
    expect(share(max * sharpness + 1, changes, time)).toBe(0);
  });

  it('notices fewer sites the further away they are', () => {
    for (let by = 1; by <= max; by++) {
      expect(Math.abs(share(by) - (100 * (max - by + 1)) / max)).toBeLessThan(5);
    }
  });

  it('costs no time, strength or luck', () => {
    const start = setUp(field, [['cache', field]], { fatigue: HOUR, nourishedUntil: 0, health: 50 });
    const { state } = look(start);
    expect(state).toEqual({ ...start, contestants: [{ ...playerOf(start), discovered: [0] }] });
  });

  it('finds nothing more on the same spot, but does from nearer', () => {
    const start = setUp(field, caches(100, east(field, 6)));
    const once = look(start).state;
    let state = once;
    for (let i = 0; i < 9; i++) state = look(state).state;
    expect(state).toEqual(once);
    const nearer = look(patchContestant(once, 0, { position: east(field, 3) }));
    expect(nearer.event.discovered.length).toBeGreaterThan(0);
  });

  it('remembers finds, reports them once and never reports lots', () => {
    const first = look(setUp(field, [['lot', field], ['cache', field], ['food', field]]));
    expect(first.event.discovered).toEqual([1, 2]);
    const { state, event } = look(first.state);
    expect(event.discovered).toEqual([]);
    expect(playerOf(state).discovered).toEqual([1, 2]);
    expect(visibleSites(state, 0)).toHaveLength(3);
  });
});

describe('standing on the very tile of a hidden site', () => {
  const worst = { ...skill(1), fatigue: LIMIT - HOUR };
  const onTile = (kind: SiteKind) => setUp(field, [[kind, field]], worst, { time: NIGHT });

  it.each<SiteKind>(['cache', 'food'])('searching always finds the %s, even when tired, unskilled and at night', (kind) => {
    const inspectOutdoors = (state: GameState): boolean => {
      const inside = accept(step(state, { type: 'enter' }));
      return playerOf(accept(step(inside, { type: 'inspect', thing: 0 }))).discovered.length > 0;
    };
    expect(rate(onTile(kind), inspectOutdoors, 300)).toBe(100);
    expect(rate(setUp(field, [[kind, east(field, 1)]], worst, { time: NIGHT }), inspectOutdoors, 300)).toBeLessThan(50);
  });

  it.each<SiteKind>(['cache', 'food'])('looking around always finds the %s, even when tired, unskilled and at night', (kind) => {
    for (let seed = 0; seed < 100; seed++) expect(look({ ...onTile(kind), seed }).event.discovered).toEqual([0]);
  });
});

describe('the hint of a hidden cache', () => {
  const hint = { onHiddenCache: true };
  const cacheEast: [SiteKind, Position][] = [['cache', east(field, 1)]];
  const walk = (state: GameState, direction: 'east' | 'west') => {
    const result = step(state, { type: 'move', direction });
    const moved = result.ok && result.events.find(({ type }) => type === 'moved');
    if (!moved) throw new Error('Did not move');
    return { state: deepFreeze(accept(result)), moved };
  };

  it('comes on stepping onto the cache, without discovering it', () => {
    const { state, moved } = walk(setUp(field, cacheEast), 'east');
    expect(moved).toMatchObject(hint);
    expect(playerOf(state).discovered).toEqual([]);
    expect(state).toEqual({ ...walk(setUp(field, []), 'east').state, sites: state.sites });
  });

  it('comes again on a later visit, but not on stepping off', () => {
    const away = walk(walk(setUp(field, cacheEast), 'east').state, 'west');
    expect(away.moved).not.toHaveProperty('onHiddenCache');
    expect(walk(away.state, 'east').moved).toMatchObject(hint);
  });

  it('does not come once the cache is discovered', () => {
    expect(walk(setUp(field, cacheEast, { discovered: [0] }), 'east').moved).not.toHaveProperty('onHiddenCache');
  });

  it.each<SiteKind>(['food', 'lot'])('does not come for a site of kind %s', (kind) => {
    expect(walk(setUp(field, [[kind, east(field, 1)]]), 'east').moved).not.toHaveProperty('onHiddenCache');
  });

  it.each<Action>([{ type: 'move', direction: 'east' }, { type: 'flee' }])('is for the player only, on $type', (action) => {
    const start = setUp(field, cacheEast);
    const arrive = (playerId: number) =>
      completeAction(copyState({ ...start, playerId }), playerOf(start), { action, startedAt: 0, endsAt: HOUR, to: east(field, 1) });
    expect(arrive(0)).toEqual([expect.objectContaining(hint)]);
    expect(arrive(1)).toEqual([expect.not.objectContaining(hint)]);
  });
});
