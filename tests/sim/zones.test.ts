import { describe, expect, it } from 'vitest';
import {
  actionCost,
  CONFIG,
  createContestant,
  createGame,
  isInActiveZone,
  isInAnnouncedZone,
  isWalkable,
  landQuadrants,
  nextActor,
  quadrantAt,
  step,
  takeTurn,
  targetZoneCount,
  terrainAt,
  wouldDieInZone,
  type Action,
  type Contestant,
  type Direction,
  type GameEvent,
  type GameState,
  type IslandMap,
  type Position,
  type StepResult,
} from '../../src/sim/index.ts';
import { HOSPITAL_ROOMS } from '../../src/sim/hospital.ts';
import { createRng } from '../../src/sim/rng.ts';
import { drawZones } from '../../src/sim/zones.ts';
import { accept, deepFreeze, patchContestant, playerOf, roundTrip, soloGame, FOOD, WELL_FED } from './helpers.ts';

const HOUR = 3600;
const DAY = 24 * HOUR;
const STEP = 450;
const REST: Action = { type: 'rest' };
const sleep = (hours: number): Action => ({ type: 'sleep', hours });

const key = ({ x, y }: Position) => `${x},${y}`;
const sameQuadrant = (a: Position, b: Position) => key(quadrantAt(a)) === key(quadrantAt(b));
const game = deepFreeze(soloGame(42));

function walkableTiles(map: IslandMap): Position[] {
  const tiles: Position[] = [];
  for (let y = 0; y < map.height; y++) {
    for (let x = 0; x < map.width; x++) {
      if (isWalkable(terrainAt(map, { x, y }))) tiles.push({ x, y });
    }
  }
  return tiles;
}
const land = walkableTiles(game.map);

/** Two neighbouring walkable tiles in different quadrants. `to` is east of `from`. */
const [from, to] = (() => {
  for (const tile of land) {
    const east = { x: tile.x + 1, y: tile.y };
    if (!sameQuadrant(tile, east) && isWalkable(terrainAt(game.map, east))) return [tile, east];
  }
  throw new Error('No quadrant border on land');
})();
/** Far from both. */
const elsewhere = land.find((t) => !sameQuadrant(t, from) && !sameQuadrant(t, to)) as Position;
const EAST: Action = { type: 'move', direction: 'east' };

/** A run with one contestant per entry, the first being the player. */
function setUp(
  contestants: Partial<Contestant>[],
  { time = 0, active = [], announced = [] }: { time?: number; active?: Position[]; announced?: Position[] } = {},
): GameState {
  return deepFreeze({
    ...game,
    time,
    zones: { active: active.map(quadrantAt), announced: announced.map(quadrantAt) },
    contestants: contestants.map((c, id) => ({ ...createContestant(id, elsewhere), ...c })),
  });
}

/** Everyone who is free takes the action, in turn. */
function all(state: GameState, action: Action): { state: GameState; events: GameEvent[] } {
  const events: GameEvent[] = [];
  let current = state;
  for (let turns = state.contestants.length; turns > 0; turns--) {
    const id = nextActor(current);
    if (id === null || events.length > 0) break;
    const result = takeTurn(current, id, action);
    current = deepFreeze(accept(result));
    if (result.ok) events.push(...result.events);
  }
  return { state: current, events };
}

const eventsOf = (result: StepResult) => (result.ok ? result.events : []);
const typesOf = (events: GameEvent[]) => events.map(({ type }) => type);

describe('zone schedule', () => {
  it('follows the design', () => {
    expect(CONFIG.zones.closedPercentByDay).toEqual([0, 6, 12, 22, 31, 44, 56]);
    expect(CONFIG.run.days).toBe(7);
  });

  it('starts with nothing active and day 2 announced', () => {
    expect(game.zones.active).toEqual([]);
    expect(game.zones.announced).toHaveLength(targetZoneCount(game.map, 2));
    expect(game.zones.announced.length).toBeGreaterThan(0);
  });

  it('activates each set at the exact dawn after it was announced, for one day', () => {
    let state = patchContestant(game, 0, { collar: 'disarmed', ...WELL_FED });
    for (let day = 2; day <= 7; day++) {
      const { announced } = state.zones;
      while (state.time < (day - 1) * DAY) {
        expect(state.zones.announced).toBe(announced);
        const result = step(state, sleep(8));
        state = deepFreeze(accept(result));
        const dawn = eventsOf(result).find((event) => event.type === 'dawn');
        if (dawn) {
          expect(state.time).toBe((day - 1) * DAY);
          expect(dawn).toEqual({ type: 'dawn', day, ...state.zones, dead: [], remaining: 1 });
        }
      }
      expect(state.zones.active).toEqual(announced);
    }
    expect(state.zones.announced).toEqual([]);
  });

  it('has a dawn at its exact time in the middle of an activity', () => {
    const start = setUp([{}], { time: DAY - HOUR, announced: [elsewhere] });
    const result = step(start, sleep(10));
    expect(playerOf(accept(result)).death).toEqual({ cause: 'kill-zone', time: DAY });
    expect(accept(result).time).toBe(DAY);
  });
});

describe('escape guarantee', () => {
  // Someone barely alive, who sleeps a full night and spends the rest of the day walking.
  const dying = { ...playerOf(game), health: 1 };
  // The last step must end before dawn, not at it.
  const reach = Math.floor((DAY - 1 - actionCost(dying, sleep(8))) / actionCost(dying, EAST));

  const { width, height } = game.map;
  const indexOf = ({ x, y }: Position) => y * width + x;

  /** Tiles safe today from which no land that is safe tomorrow is in reach. Own search. */
  function trapped(tiles: Position[], active: readonly Position[], next: readonly Position[]) {
    const [today, tomorrow] = [new Set(active.map(indexOf)), new Set(next.map(indexOf))];
    const open = tiles.filter((tile) => !today.has(indexOf(quadrantAt(tile))));
    // Tiles nobody can be on stay at -1, which no path improves on.
    const distance = new Float64Array(width * height).fill(-1);
    const queue: Position[] = [];
    for (const tile of open) {
      const closes = tomorrow.has(indexOf(quadrantAt(tile)));
      distance[indexOf(tile)] = closes ? Infinity : 0;
      if (!closes) queue.push(tile);
    }
    for (const { x, y } of queue) {
      const steps = (distance[indexOf({ x, y })] as number) + 1;
      for (const next of [{ x: x + 1, y }, { x: x - 1, y }, { x, y: y + 1 }, { x, y: y - 1 }]) {
        if (steps < (distance[indexOf(next)] as number)) {
          distance[indexOf(next)] = steps;
          queue.push(next);
        }
      }
    }
    return open.filter((tile) => (distance[indexOf(tile)] as number) > reach);
  }

  it('checks something real', () => {
    expect(reach).toBe(31);
    const everything = landQuadrants(game.map);
    expect(trapped(land, [], everything)).toHaveLength(land.length);
    expect(trapped(land, [], [])).toEqual([]);
  });

  it('holds from every safe tile on every day across 200 seeds', { timeout: 240_000 }, () => {
    for (let seed = 0; seed < 200; seed++) {
      let state = patchContestant(soloGame(seed), 0, { collar: 'disarmed', ...WELL_FED });
      const tiles = walkableTiles(state.map);
      const onLand = new Set(tiles.map((tile) => key(quadrantAt(tile))));
      expect(new Set(landQuadrants(state.map).map(key))).toEqual(onLand);

      const base = key(quadrantAt(state.sites.find(({ kind }) => kind === 'base')?.position as Position));
      let days = 0;
      const check = (day: number) => {
        const { active, announced } = state.zones;
        const label = `seed ${seed}, day ${day}`;
        expect(trapped(tiles, active, announced), label).toEqual([]);
        expect(announced.every((q) => onLand.has(key(q))), label).toBe(true);
        expect(new Set(announced.map(key)).size, label).toBe(announced.length);
        expect(announced.some((q) => key(q) === base), `${label}: base`).toBe(day < 7);
        expect(active.some((q) => key(q) === base), `${label}: base`).toBe(day > 1);
        const target = Math.round((onLand.size * (CONFIG.zones.closedPercentByDay[day] ?? 0)) / 100);
        expect(announced.length, label).toBeLessThanOrEqual(target);
        days++;
      };
      check(1);
      while (state.outcome === null) {
        const result = step(state, sleep(10));
        state = accept(result);
        for (const event of eventsOf(result)) if (event.type === 'dawn') check(event.day);
      }
      expect(days).toBe(7);
    }
  });

  it('closes fewer when the target would trap someone', () => {
    // Six quadrants hold one lone tile each. Two more are joined by a road, so one can close.
    const rows = Array.from({ length: 128 }, (_, y) => {
      if (y === 8) return ','.repeat(32) + '~'.repeat(96);
      if (y === 40) return (' '.repeat(8) + ',' + ' '.repeat(7)).repeat(6).padEnd(128).replaceAll(' ', '~');
      return '~'.repeat(128);
    });
    const map = { width: 128, height: 128, rows };
    expect(landQuadrants(map)).toHaveLength(8);
    expect(targetZoneCount(map, 7)).toBe(4);
    for (let seed = 0; seed < 50; seed++) {
      const zones = drawZones(createRng(seed, 0), map, [], 7);
      expect(zones).toHaveLength(1);
      expect(zones[0]?.y).toBe(0);
    }
  });
});

describe('permanent zones', () => {
  const map = game.map;
  const base = quadrantAt(game.sites.find(({ kind }) => kind === 'base')?.position as Position);
  const draw = (day: number, seed = 1) => drawZones(createRng(seed, 0), map, [], day, [base]);

  it('are closed from day 2 to the last day, within the target', () => {
    expect(draw(1)).toEqual([]);
    for (let day = 2; day <= 7; day++) {
      expect(draw(day)).toContainEqual(base);
      expect(draw(day)).toHaveLength(targetZoneCount(map, day));
    }
    expect(draw(8)).toEqual([]);
  });

  it('leave the rest to chance', () => {
    const others = Array.from({ length: 20 }, (_, seed) => JSON.stringify(draw(2, seed)));
    expect(new Set(others).size).toBeGreaterThan(10);
  });
});

describe('deaths in kill zones', () => {
  it('kills someone asleep when the zone activates, before they wake', () => {
    const start = setUp([{ position: from, items: [FOOD] }, {}, {}], {
      time: DAY - HOUR,
      announced: [from],
    });
    const { state, events } = all(start, sleep(8));
    expect(typesOf(events)).toEqual(['dawn', 'died', 'ended']);
    expect(events[1]).toEqual({ type: 'died', contestantId: 0, cause: 'kill-zone' });
    expect(playerOf(state)).toMatchObject({
      health: 0,
      activity: null,
      position: from,
      items: [FOOD],
      death: { cause: 'kill-zone', time: DAY },
    });
    expect(state).toMatchObject({ time: DAY, outcome: 'died' });
  });

  it('kills someone who walks in, after the step', () => {
    const start = setUp([{ position: from }, {}], { active: [to] });
    const moving = accept(takeTurn(start, 0, EAST));
    const result = takeTurn(moving, 1, REST);
    expect(typesOf(eventsOf(result))).toEqual(['moved', 'died', 'ended']);
    const player = playerOf(accept(result));
    expect(player.position).toEqual(to);
    expect(player.death).toEqual({ cause: 'kill-zone', time: STEP });
  });

  it('spares a disarmed collar, asleep or walking', () => {
    const walked = accept(step(setUp([{ position: from, collar: 'disarmed' }], { active: [to] }), EAST));
    expect(playerOf(walked)).toMatchObject({ position: to, health: 100, death: null });
    expect(isInActiveZone(walked, to)).toBe(true);
    expect(isInActiveZone(walked, from)).toBe(false);

    const asleep = setUp([{ position: from, collar: 'disarmed' }], { time: DAY - HOUR, announced: [from] });
    expect(playerOf(accept(step(asleep, sleep(8)))).death).toBeNull();
  });

  it('does not kill in a zone that is only announced', () => {
    const walked = accept(step(setUp([{ position: from }], { announced: [to] }), EAST));
    expect(playerOf(walked).death).toBeNull();
  });

  it('reads out at each dawn those who died since the last, with its own victims a day later', () => {
    const early: Partial<Contestant> = { health: 0, death: { cause: 'kill-zone', time: 5 * HOUR } };
    const start = setUp([{ collar: 'disarmed' }, early, { position: from }, {}, {}], {
      time: DAY - HOUR,
      announced: [from],
    });
    let { state, events } = all(start, REST);
    // Contestant 2 dies at this very dawn, but is not read out yet and so still counts.
    expect(events[0]).toMatchObject({ type: 'dawn', day: 2, dead: [1], remaining: 4 });
    expect(events[1]).toEqual({ type: 'died', contestantId: 2, cause: 'kill-zone' });

    state = { ...state, time: 2 * DAY - HOUR, zones: { active: [], announced: [] } };
    ({ state, events } = all(state, REST));
    expect(events[0]).toMatchObject({ type: 'dawn', day: 3, dead: [2], remaining: 3 });
    state = { ...state, time: 3 * DAY - HOUR, zones: { active: [], announced: [] } };
    expect(all(state, REST).events[0]).toMatchObject({ type: 'dawn', day: 4, dead: [] });
  });
});

describe('waking at the dawn announcement', () => {
  // The draw depends only on the RNG and today's zones, so this shows what dawn will announce.
  const beforeDawn = setUp([{}], { time: DAY - 2 * HOUR });
  const nextDay = accept(step(beforeDawn, sleep(2)));
  const named = land.find((tile) => isInAnnouncedZone(nextDay, tile)) as Position;
  const unnamed = land.find((tile) => !isInAnnouncedZone(nextDay, tile)) as Position;
  const at = (...contestants: Partial<Contestant>[]): GameState => ({
    ...beforeDawn,
    contestants: contestants.map((c, id) => ({ ...createContestant(id, unnamed), ...c })),
  });
  const tired = { position: named, fatigue: 20 * HOUR };

  it('wakes a sleeper at dawn, rested for the hours they slept and free to act', () => {
    const result = step(at(tired), sleep(8));
    expect(eventsOf(result).slice(1)).toEqual([
      { type: 'woken', contestantId: 0, cause: 'zone-announced', healed: 0, blockedBy: 'full-health', endsStarving: true },
    ]);
    const state = accept(result);
    expect(state.time).toBe(DAY);
    expect(playerOf(state)).toMatchObject({ activity: null, health: 100, fatigue: 16 * HOUR });
    expect(nextActor(state)).toBe(0);
  });

  it('counts the share of the sleep they got when injury slows it down', () => {
    const state = accept(step(at({ ...tired, health: 10 }), sleep(8)));
    expect(state.time).toBe(DAY);
    expect(playerOf(state).fatigue).toBe(18 * HOUR);
  });

  it('wakes NPCs and disarmed collars too, but nobody elsewhere', () => {
    const start = at({}, tired, { ...tired, collar: 'disarmed' });
    const { state, events } = all(start, sleep(8));
    expect(events.slice(1).map((e) => [e.type, 'contestantId' in e && e.contestantId])).toEqual([
      ['woken', 1],
      ['woken', 2],
    ]);
    expect(playerOf(state).activity?.endsAt).toBe(DAY + 6 * HOUR);
    expect(nextActor(state)).toBe(1);
  });

  it('interrupts only sleep', () => {
    const rest = { action: { type: 'rest' as const }, startedAt: DAY - HOUR, endsAt: DAY + HOUR };
    const { state, events } = all(at({ ...tired, activity: rest }, tired), sleep(8));
    expect(events.slice(1).map((e) => 'contestantId' in e && e.contestantId)).toEqual([1]);
    expect(playerOf(state).activity).toEqual(rest);
  });

  it('lets a sleep that ends at dawn finish normally', () => {
    const result = step(at(tired), sleep(2));
    expect(typesOf(eventsOf(result))).toEqual(['dawn', 'slept']);
    expect(playerOf(accept(result)).fatigue).toBe(16 * HOUR);
  });

  it('does not wake them again, and kills them if they sleep on through activation', () => {
    let state = accept(step(at(tired), sleep(8)));
    const events: GameEvent[] = [];
    while (state.outcome === null) {
      const result = step(state, sleep(10));
      events.push(...eventsOf(result));
      state = accept(result);
    }
    expect(typesOf(events)).toEqual(['slept', 'slept', 'dawn', 'died', 'ended']);
    expect(playerOf(state).death).toEqual({ cause: 'kill-zone', time: 2 * DAY });
  });

  it('kills rather than wakes when the quadrant closes now and is announced again', () => {
    for (let seed = 0; seed < 50; seed++) {
      const start = { ...at(tired), rng: createRng(seed, 0), zones: { active: [], announced: [quadrantAt(named)] } };
      const result = step(start, sleep(8));
      expect(typesOf(eventsOf(result))).toEqual(['dawn', 'died', 'ended']);
    }
  });
});

describe('activities that end exactly at dawn', () => {
  const walkAt = (time: number, zones: { active?: Position[]; announced?: Position[] }) =>
    step(setUp([{ position: from }], { time, ...zones }), EAST);

  it('is too late to leave a closing quadrant', () => {
    const result = walkAt(DAY - STEP, { announced: [from] });
    expect(typesOf(eventsOf(result))).toEqual(['dawn', 'died', 'ended']);
    expect(playerOf(accept(result)).position).toEqual(from);
  });

  it('is in time to leave one tick earlier', () => {
    const left = accept(walkAt(DAY - STEP - 1, { announced: [from] }));
    expect(left.time).toBe(DAY - 1);
    expect(playerOf(accept(step(left, REST))).death).toBeNull();
  });

  it('judges a step by the new zones, not the old ones', () => {
    const entered = walkAt(DAY - STEP, { announced: [to] });
    expect(typesOf(eventsOf(entered))).toEqual(['dawn', 'moved', 'died', 'ended']);
    const reopened = walkAt(DAY - STEP, { active: [to] });
    expect(typesOf(eventsOf(reopened))).toEqual(['dawn', 'moved']);
  });
});

describe('wouldDieInZone', () => {
  const EAT: Action = { type: 'eat' };
  const WEST: Action = { type: 'move', direction: 'west' };

  it.each<[string, Action, number, { active?: Position[]; announced?: Position[] }, boolean]>([
    ['walks into an active zone', EAST, 0, { active: [to] }, true],
    ['walks into an announced zone', EAST, 0, { announced: [to] }, false],
    ['walks into a zone closing at the end of the step', EAST, DAY - STEP, { announced: [to] }, true],
    ['walks into a zone closing just after', EAST, DAY - STEP - 1, { announced: [to] }, false],
    ['walks into a zone that opens at the end of the step', EAST, DAY - STEP, { active: [to] }, false],
    ['walks out too late', EAST, DAY - STEP, { announced: [from] }, true],
    ['walks out in time', EAST, DAY - STEP - 1, { announced: [from] }, false],
    ['sleeps through the closing', sleep(8), DAY - 4 * HOUR, { announced: [from] }, true],
    ['sleeps and wakes in time', sleep(8), DAY - 8 * HOUR - 1, { announced: [from] }, false],
    ['sleeps elsewhere', sleep(8), DAY - 4 * HOUR, { announced: [to] }, false],
    ['rests until the closing', REST, DAY - HOUR, { announced: [from] }, true],
    ['looks around just before the closing', { type: 'scan' }, DAY - 1, { announced: [from] }, false],
  ])('agrees with what happens to someone who %s', (_, action, time, zones, expected) => {
    const state = setUp([{ position: from }], { time, ...zones });
    expect(wouldDieInZone(state, playerOf(state), action)).toBe(expected);
    const after = playerOf(accept(step(state, action)));
    expect(after.death?.cause === 'kill-zone').toBe(expected);
  });

  it('sees a collapse that would last through the closing', () => {
    const limit = CONFIG.sleep.exhaustedAfterHours * HOUR;
    const cases: [fatigue: number, time: number, announced: Position, expected: boolean][] = [
      [limit - 1, DAY - 4 * HOUR, from, true],
      [limit - 3 * HOUR, DAY - 4 * HOUR, from, false],
      [limit - 1, DAY - 4 * HOUR, to, false],
      [limit - 1, DAY - 12 * HOUR, from, false],
    ];
    for (const [fatigue, time, announced, expected] of cases) {
      const state = setUp([{ position: from, fatigue, items: [FOOD] }], { time, announced: [announced] });
      expect(wouldDieInZone(state, playerOf(state), EAT)).toBe(expected);
      const after = playerOf(accept(step(state, EAT)));
      expect(after.death?.cause === 'kill-zone').toBe(expected);
      // Resting is not tiring, so nobody collapses from it.
      expect(wouldDieInZone(state, playerOf(state), REST)).toBe(false);
      expect(playerOf(accept(step(state, REST))).death).toBeNull();
    }
    // Collapsing right after the step into the closing area, and right after the step out of it.
    const walker = { position: from, fatigue: limit - 1 };
    const time = DAY - 4 * HOUR;
    const into = setUp([walker], { time, announced: [to] });
    const out = setUp([walker], { time, announced: [from] });
    expect([into, out].map((state) => wouldDieInZone(state, playerOf(state), EAST))).toEqual([true, false]);
  });

  it('allows for a collapse that ends just before the closing', () => {
    const fatigue = CONFIG.sleep.exhaustedAfterHours * HOUR;
    const cost = actionCost({ ...createContestant(0, from), fatigue }, REST);
    const total = cost + CONFIG.sleep.collapseHours * HOUR;
    for (const [spare, expected] of [[0, true], [1, false]] as const) {
      const time = DAY - total - spare;
      const state = setUp([{ position: from, fatigue }], { time, announced: [from] });
      expect(wouldDieInZone(state, playerOf(state), REST)).toBe(expected);
      expect(playerOf(accept(step(state, REST))).death !== null).toBe(expected);
    }
  });

  it('counts how tiring it is to break a door with bare hands', () => {
    const door = createGame(1, { contestants: 1, scenario: 'pharmacy-hands' });
    const { position } = playerOf(door);
    const action: Action = { type: 'open-door', room: HOSPITAL_ROOMS.indexOf('pharmacy'), way: 'break', tool: null };
    const strained = (CONFIG.sleep.exhaustedAfterHours - CONFIG.locks.ways.break.hands.tiringHours) * HOUR;
    const cost = actionCost({ ...playerOf(door), fatigue: strained }, action);
    for (const [fatigue, expected] of [[strained - 1, true], [strained - cost - 1, false]] as const) {
      const state = patchContestant({ ...door, time: DAY - 4 * HOUR, zones: { active: [], announced: [quadrantAt(position)] } }, 0, { fatigue });
      expect(wouldDieInZone(state, playerOf(state), action)).toBe(expected);
      expect(playerOf(accept(step(state, action))).death?.cause === 'kill-zone').toBe(expected);
    }
  });

  it('counts the extra time that injury takes', () => {
    const state = setUp([{ position: from, health: 10 }], { time: DAY - 2 * HOUR, announced: [from] });
    expect(wouldDieInZone(state, playerOf(state), REST)).toBe(true);
    expect(wouldDieInZone(state, { ...playerOf(state), health: 100 }, REST)).toBe(false);
  });

  it('is false for a disarmed collar and for a rejected action', () => {
    const safe = setUp([{ position: from, collar: 'disarmed' }], { active: [to] });
    expect(wouldDieInZone(safe, playerOf(safe), EAST)).toBe(false);
    const shore = land.find((tile) => !isWalkable(terrainAt(game.map, { x: tile.x - 1, y: tile.y })));
    const blocked = setUp([{ position: shore as Position }], { active: [shore as Position] });
    expect(wouldDieInZone(blocked, playerOf(blocked), WEST)).toBe(false);
  });
});

describe('end of the run', () => {
  const lastHour = { time: 7 * DAY - HOUR };

  it('detonates every live collar when more than one is left', () => {
    const { state, events } = all(setUp([{}, {}, {}], lastHour), sleep(8));
    expect(events).toEqual([
      ...[0, 1, 2].map((contestantId) => ({ type: 'died', contestantId, cause: 'detonation' })),
      { type: 'ended', outcome: 'died' },
    ]);
    expect(state).toMatchObject({ time: 7 * DAY, outcome: 'died' });
    expect(state.contestants.map((c) => c.death)).toEqual(
      new Array(3).fill({ cause: 'detonation', time: 7 * DAY }),
    );
  });

  it('does not detonate before the last day is over', () => {
    const { state } = all(setUp([{}, {}], { time: 7 * DAY - HOUR - 1 }), REST);
    expect(state).toMatchObject({ time: 7 * DAY - 1, outcome: null });
  });

  it('spares disarmed collars from the detonation', () => {
    const { state } = all(setUp([{ collar: 'disarmed' }, {}, {}], lastHour), REST);
    expect(state.contestants.map((c) => c.death?.cause)).toEqual([undefined, 'detonation', 'detonation']);
    expect(state.outcome).toBe('sole-survivor');
  });

  it('runs out of time without detonating for a single live collar', () => {
    const { state, events } = all(setUp([{}, { collar: 'disarmed' }], lastHour), REST);
    expect(events).toEqual([{ type: 'ended', outcome: 'time-up' }]);
    expect(state.contestants.every((c) => c.death === null)).toBe(true);
  });

  it('is won as soon as the player is the only one left', () => {
    const start = setUp([{}, { position: from }], { active: [to] });
    const result = takeTurn(accept(takeTurn(start, 0, sleep(8))), 1, EAST);
    expect(typesOf(eventsOf(result))).toEqual(['moved', 'died', 'ended']);
    expect(accept(result)).toMatchObject({ time: STEP, outcome: 'sole-survivor' });
  });

  it('continues while two others remain, even one with a disarmed collar', () => {
    const start = setUp([{}, { position: from }, { collar: 'disarmed' }], {
      time: DAY - HOUR,
      announced: [from],
    });
    const { state } = all(start, REST);
    expect(state.contestants[1]?.death).not.toBeNull();
    expect(state.outcome).toBeNull();
  });

  it('is lost if the player and the last rival die together', () => {
    const { state } = all(setUp([{ position: from }, { position: from }], { active: [to] }), EAST);
    expect(state.contestants.every((c) => c.death?.time === STEP)).toBe(true);
    expect(state.outcome).toBe('died');
  });

  it('lets a game with a single contestant run all 7 days before winning', () => {
    let state = patchContestant(game, 0, WELL_FED);
    for (let hour = 0; hour < 7 * 24; hour++) {
      expect(state.outcome).toBeNull();
      // Nothing closes, so only the clock can end the run.
      state = { ...state, zones: { active: [], announced: [] } };
      state = accept(step(state, sleep(1)));
    }
    expect(state).toMatchObject({ time: 7 * DAY, outcome: 'sole-survivor' });
    expect(playerOf(state).death).toBeNull();
  });

  it('rejects everything afterwards', () => {
    const dead = all(setUp([{ position: from }, {}, {}], { active: [to] }), EAST).state;
    const won = accept(step(setUp([{}], lastHour), REST));
    expect([dead.outcome, won.outcome]).toEqual(['died', 'sole-survivor']);
    for (const state of [dead, won]) {
      expect(nextActor(state)).toBeNull();
      for (const id of [0, 1, 99]) {
        const result = takeTurn(state, id, REST);
        expect(result).toEqual({ ok: false, state, reason: 'run-over' });
        expect(result.state).toBe(state);
      }
    }
  });
});

describe('determinism over a full run', () => {
  /** Ten contestants wander until the run ends. The player cannot die in a zone. */
  function play(state: GameState, onTurn: (state: GameState) => GameState): GameState {
    const directions: Direction[] = ['north', 'east', 'south', 'west'];
    let current = state;
    for (let turn = 0; ; turn++) {
      const id = nextActor(current);
      if (id === null) return current;
      const tired = (current.contestants[id]?.fatigue ?? 0) > 16 * HOUR;
      const walk: Action = { type: 'move', direction: directions[(turn * 7 + id) % 4] as Direction };
      const result = takeTurn(current, id, tired ? sleep(8) : turn % 3 === 0 ? REST : walk);
      current = onTurn(result.ok ? result.state : accept(takeTurn(current, id, REST)));
    }
  }

  it('gives the same run again, with or without a JSON round trip after every turn', () => {
    const start = {
      ...game,
      contestants: Array.from({ length: 10 }, (_, id) => ({
        ...createContestant(id, land[id * 700] as Position),
        collar: id === 0 ? ('disarmed' as const) : ('live' as const),
      })),
    };
    const end = play(deepFreeze(start), deepFreeze);
    expect(end.outcome).not.toBeNull();
    expect(end.contestants.some((c) => c.death?.cause === 'kill-zone')).toBe(true);
    expect(roundTrip(end)).toStrictEqual(end);
    expect(play(start, roundTrip)).toStrictEqual(end);
  });
});
