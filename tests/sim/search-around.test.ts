import { describe, expect, it } from 'vitest';
import {
  CONFIG,
  DIRECTIONS,
  parseReplay,
  playReplay,
  quadrantAt,
  recordAction,
  searchAroundView,
  startReplay,
  step,
  takeTurn,
  terrainAt,
  visibleScene,
  wouldDieInZone,
  type Action,
  type Contestant,
  type GameEvent,
  type GameState,
  type Position,
  type Site,
} from '../../src/sim/index.ts';
import { searchAround } from '../../src/sim/search-around.ts';
import { tilesWhere, toPosition } from '../../src/sim/grid.ts';
import { distance } from '../../src/sim/map.ts';
import { accept, deepFreeze, patchContestant, playerOf, soloGame, WELL_FED } from './helpers.ts';
import { busy, HERE, person, scene } from './people.ts';

const HOUR = 3600;
const DAY = 24 * HOUR;
const EACH = (CONFIG.locations.inspectMinutes / 60) * HOUR;
const ENTER: Action = { type: 'enter' };
const AROUND: Action = { type: 'search-around' };
const inspect = (thing: number): Action => ({ type: 'inspect', thing });

const start = soloGame(42);
const game = deepFreeze(patchContestant({ ...start, sites: start.sites.filter(({ kind }) => kind === 'lot') }, 0, { items: [], ...WELL_FED }));

const FOREST = tilesWhere(() => true).map(toPosition).filter(
  (tile) => terrainAt(game.map, tile) === 'forest' && !game.sites.some(({ position }) => distance(position, tile) === 0),
);

const enter = (position: Position, changes: Partial<Contestant> = {}, state = game): GameState =>
  deepFreeze(accept(step(patchContestant(state, 0, { position, ...changes }), ENTER)));

function search(state: GameState): { state: GameState; events: GameEvent[]; searched: number[] } {
  const result = step(state, AROUND);
  if (!result.ok) throw new Error(`Rejected: ${result.reason}`);
  return { ...result, searched: searchedIn(result.events) };
}
const searchedIn = (events: readonly GameEvent[]) => events.flatMap((event) => (event.type === 'inspected' ? [event.thing] : []));
const unopened = (state: GameState) => visibleScene(state, 0)?.things.filter(({ isOpened }) => !isOpened).map(({ id }) => id) ?? [];
const reasonOf = (state: GameState) => {
  const result = step(state, AROUND);
  return result.ok ? null : result.reason;
};

/** Do the same with one action for each thing. */
function oneByOne(before: GameState, events: readonly GameEvent[]) {
  const done: { state: GameState; events: GameEvent[] } = { state: before, events: [] };
  for (const thing of searchedIn(events)) {
    const result = step(done.state, inspect(thing));
    done.state = accept(result);
    if (result.ok) done.events.push(...result.events);
  }
  return done;
}

const spots = FOREST.slice(0, 200).map((position) => {
  const before = enter(position);
  return { before, ...search(before) };
});
const barren = spots.find(({ state }) => unopened(state).length === 0 && playerOf(state).items.length === 0) as (typeof spots)[number];

describe('searching around', () => {
  it('finds the same in the same time as searching one thing after another', () => {
    for (const { before, state, events } of spots) expect(oneByOne(before, events)).toEqual({ state, events });
  });

  it('stops at the first find, and otherwise goes through everything', () => {
    const lucky = spots.filter(({ state }) => playerOf(state).items.length > 0);
    expect(lucky.length).toBeGreaterThan(30);
    expect(lucky.some(({ state }) => unopened(state).length > 0)).toBe(true);
    for (const { events } of lucky) expect(events.at(-1)).toMatchObject({ type: 'inspected', found: [{ type: 'wild-plants' }] });
    for (const { state } of spots.filter((spot) => !lucky.includes(spot))) expect(unopened(state)).toEqual([]);
  });

  it('stops where the ground has been picked clean', () => {
    const { position } = playerOf(barren.before);
    const used = { ...game, foraged: [{ position, recoversAt: 2 * DAY }] };
    const { events } = search(enter(position, {}, used));
    expect(events).toMatchObject([{ type: 'inspected', pickedClean: true }]);
  });

  it('stops when a hidden place comes to light', () => {
    const { position } = playerOf(barren.before);
    const cache: Site = { id: 999, kind: 'cache', position: { x: position.x + 1, y: position.y }, items: [] };
    const near = enter(position, {}, { ...game, sites: [...game.sites, cache] });
    const seen = Array.from({ length: 30 }, (_, a) => search({ ...near, rng: { a, b: a * 7919, c: a * 104729, d: 1 } })).filter(
      ({ state }) => playerOf(state).discovered.includes(cache.id),
    );
    expect(seen.length).toBeGreaterThan(5);
    expect(seen.some(({ searched }) => searched.length === 1)).toBe(true);
    for (const { events } of seen) expect(events.at(-1)).toMatchObject({ discovered: [cache.id] });
  });

  it('leaves out what has been opened, and is not possible once everything has', () => {
    const [first, ...others] = unopened(barren.before);
    const partly = accept(step(barren.before, inspect(first as number)));
    expect(searchAroundView(partly)?.things).toEqual(others);
    expect(search(partly).searched).not.toContain(first);
    expect(reasonOf(barren.state)).toBe('out-of-reach');
    expect(searchAroundView(barren.state)).toBeNull();
  });

  it('is only for places outdoors', () => {
    const lot = game.sites[0] as Site;
    expect(reasonOf(game)).toBe('not-in-location');
    expect(reasonOf(enter(lot.position))).toBe('out-of-reach');
    expect([searchAroundView(game), searchAroundView(enter(lot.position))]).toEqual([null, null]);
  });

  it('says how long it takes if nothing turns up', () => {
    const view = searchAroundView(barren.before);
    expect(view).toEqual({ things: barren.searched, longest: barren.searched.length * EACH });
    expect(barren.state.time - barren.before.time).toBe(view?.longest);
  });

  it('replays exactly', () => {
    let state: GameState = start;
    let replay = startReplay({ commit: 'x', isDirty: false }, 42, { contestants: 1 }, state);
    const offBase = DIRECTIONS.map((direction): Action => ({ type: 'move', direction })).find((move) => step(start, move).ok);
    for (const action of [offBase as Action, ENTER, AROUND]) {
      state = accept(step(state, action));
      replay = recordAction(replay, action, state);
    }
    const parsed = parseReplay(JSON.stringify(replay));
    if (!parsed.ok) throw new Error('Not a replay');
    expect(playReplay(parsed.replay)).toMatchObject({ divergence: null, state });
  });
});

describe('searching around while hungry, tired or hurt', () => {
  const { before, searched } = barren;
  const { sleep } = CONFIG;
  const player = playerOf(before);
  const fatigueAt = (share: number) => (sleep.tiredAfterHours + share * (sleep.exhaustedAfterHours - sleep.tiredAfterHours)) * HOUR;
  const but = (changes: Partial<Contestant>) => patchContestant(before, 0, changes);

  it('stops when the player begins to starve, before it costs health', () => {
    const { state, searched: inTime } = search(but({ nourishedUntil: before.time + 2 * EACH }));
    expect(inTime).toEqual(searched.slice(0, 2));
    expect(playerOf(state).health).toBe(player.health);
  });

  it('does one thing at a time for someone starving, and says so', () => {
    const starving = but({ nourishedUntil: before.time });
    expect(searchAroundView(starving)).toEqual({ things: searched, longest: EACH });
    const once = search(starving);
    expect(once.searched).toEqual(searched.slice(0, 1));
    expect(search(once.state).searched).toEqual(searched.slice(1, 2));
  });

  it('stops when the player loses health, whatever the reason', () => {
    const result = searchAround(before, (state, action) => {
      const next = takeTurn(state, 0, action);
      if (!next.ok || action.thing !== searched[1]) return next;
      return { ...next, state: patchContestant(next.state, 0, { health: player.health - 1 }) };
    });
    expect(result.ok && searchedIn(result.events)).toEqual(searched.slice(0, 2));
  });

  it.each(sleep.warnings)('stops when the player is tired enough for the warning $level', ({ from }) => {
    expect(search(but({ fatigue: fatigueAt(from) - 1 })).searched).toEqual(searched.slice(0, 1));
  });

  it('goes through everything for someone hungry or tired who gets no worse', () => {
    const hungry = but({ nourishedUntil: before.time + searched.length * EACH + 1 });
    expect(search(hungry).searched).toEqual(searched);
    const warnedBefore = but({ fatigue: fatigueAt(sleep.warnings[1].from) });
    expect(search(warnedBefore).searched).toEqual(searched);
  });
});

describe('searching around in a closing area', () => {
  const { before, searched } = barren;
  const closing = (time: number): GameState => ({
    ...before,
    time,
    zones: { active: [], announced: [quadrantAt(playerOf(before).position)] },
  });

  it('stops while there is still time to live', () => {
    const { state, searched: inTime } = search(closing(DAY - 2 * EACH - 1));
    expect(inTime).toEqual(searched.slice(0, 2));
    expect(playerOf(state).death).toBeNull();
  });

  it('warns if the first thing already takes too long', () => {
    for (const [time, isDeadly] of [[DAY - EACH, true], [DAY - EACH - 1, false]] as const) {
      const state = closing(time);
      expect(wouldDieInZone(state, playerOf(state), AROUND)).toBe(isDeadly);
      expect(playerOf(search(state).state).death !== null).toBe(isDeadly);
    }
  });
});

describe('searching around with others about', () => {
  const inField = accept(step(scene([]), ENTER));
  const { time } = inField;
  /** Someone who gets here while the player is on the third thing. */
  const walker = person(1, {
    position: { x: HERE.x - 2, y: HERE.y },
    ...busy({ type: 'move', direction: 'east' }, time, time + 2.5 * EACH),
  });
  const met = { ...inField, contestants: [playerOf(inField), walker] };

  it('is cut short by whoever comes along, and keeps what was done by then', () => {
    const cutShort = Array.from({ length: 60 }, (_, a) => search({ ...met, rng: { a, b: a * 7919, c: 5, d: 1 } })).filter(
      ({ events }) => events.some(({ type }) => type === 'interrupted'),
    );
    expect(cutShort.length).toBeGreaterThan(0);
    for (const { state, events, searched } of cutShort) {
      expect(events).toContainEqual({ type: 'interrupted', contestantId: 0, action: 'inspect', healed: 0 });
      expect(state.encounter).not.toBeNull();
      expect(state.time).toBe(time + 2.5 * EACH);
      expect(searched).toEqual(unopened(met).slice(0, 2));
      expect(unopened(state)).toEqual(unopened(met).slice(2));
    }
    expect(reasonOf((cutShort[0] as (typeof cutShort)[number]).state)).toBe('in-encounter');
  });

  it('is for the player only', () => {
    const together = { ...inField, contestants: [{ ...playerOf(inField), ...busy(ENTER) }, { ...playerOf(inField), id: 1 }] };
    expect(takeTurn(together, 1, AROUND)).toMatchObject({ ok: false, reason: 'invalid-action' });
  });
});
