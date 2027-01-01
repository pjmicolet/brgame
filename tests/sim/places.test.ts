import { describe, expect, it } from 'vitest';
import {
  actionCost,
  CONFIG,
  createContestant,
  quadrantAt,
  step,
  takeTurn,
  terrainAt,
  visibleScene,
  wouldDieInZone,
  type Action,
  type Contestant,
  type GameEvent,
  type GameState,
  type Item,
  type Position,
  type Scene,
  type Site,
  type SiteKind,
  type Terrain,
} from '../../src/sim/index.ts';
import { THINGS } from '../../src/sim/furniture.ts';
import { generateIsland } from '../../src/sim/island.ts';
import { describePlace, forgetOldTraces, hoardsIn, placeOfSite } from '../../src/sim/places.ts';
import { accept, deepFreeze, FOOD, patchContestant, playerOf, roundTrip, soloGame, WELL_FED } from './helpers.ts';

const HOUR = 3600;
const DAY = 24 * HOUR;
const MINUTE = 60;
const ENTER: Action = { type: 'enter' };
const LEAVE: Action = { type: 'leave' };
const inspect = (thing: number): Action => ({ type: 'inspect', thing });
const go = (room: number): Action => ({ type: 'go', room });

const game = deepFreeze(soloGame(42));
const LIMIT = CONFIG.sleep.exhaustedAfterHours * HOUR;
const { stats } = createContestant(0, { x: 0, y: 0 });

/** The player at a position, knowing every site, with no items. */
function at(position: Position, changes: Partial<Contestant> = {}, state = game): GameState {
  const discovered = state.sites.map(({ id }) => id);
  return deepFreeze(
    patchContestant(state, 0, { position, location: null, discovered, items: [], ...WELL_FED, ...changes }),
  );
}
const sceneOf = (state: GameState, id = 0): Scene => {
  const scene = visibleScene(state, id);
  if (!scene) throw new Error('Not in a place');
  return scene;
};
const act = (state: GameState, ...actions: Action[]): GameState =>
  actions.reduce((current, action) => deepFreeze(accept(step(current, action))), state);

type Inspected = Extract<GameEvent, { type: 'inspected' }>;
function look(state: GameState, thing: number): { state: GameState; event: Inspected } {
  const result = step(state, inspect(thing));
  const event = result.ok ? result.events.find((e): e is Inspected => e.type === 'inspected') : undefined;
  if (!event) throw new Error('Nothing inspected');
  return { state: deepFreeze(accept(result)), event };
}

const reasonOf = (state: GameState, action: Action) => {
  const result = step(state, action);
  return result.ok ? null : result.reason;
};
/** As if someone else had done all that was done to places. */
const doneByAnother = (state: GameState): GameState => {
  const byAnother = <T extends { by: number }>(list: readonly T[]) => list.map((one) => ({ ...one, by: 1 }));
  const traces = Object.entries(state.traces).map(([place, trace]) => [
    place,
    { ...trace, searched: byAnother(trace.searched), taken: byAnother(trace.taken) },
  ]);
  return { ...state, traces: Object.fromEntries(traces) };
};
const ROLLS = Array.from({ length: 2000 }, (_, i) => ({ a: i, b: i * 7919, c: i * 104729, d: 1 }));
/** In how many of a hundred searches something is found. */
const findRate = (state: GameState, thing: number) =>
  ROLLS.filter((rng) => look({ ...state, rng }, thing).event.found.length > 0).length / (ROLLS.length / 100);

const sitesOf = (kind: SiteKind, state = game): Site[] => state.sites.filter((s) => s.kind === kind);
const placeAt = (site: Site, state = game) => describePlace(state, placeOfSite(site));
/** A building with more than one room beyond the entrance. */
const bigLot = sitesOf('lot').find((site) => placeAt(site).rooms.length >= 3) as Site;

function openGround(terrain: Terrain): Position {
  for (let y = 0; y < game.map.height; y++) {
    for (let x = 0; x < game.map.width; x++) {
      const taken = game.sites.some(({ position }) => position.x === x && position.y === y);
      if (!taken && terrainAt(game.map, { x, y }) === terrain) return { x, y };
    }
  }
  throw new Error(`No ${terrain}`);
}

describe('layouts', () => {
  // A cache is a single crate: see below. The hospital is laid out by other rules: see hospital.test.ts.
  it.each([0, 25, 50, 75])('are sound for every site on 25 islands from seed %i', (first) => {
    const kinds = new Set<string>();
    for (let seed = first; seed < first + 25; seed++) {
      const { map, sites } = generateIsland(seed);
      const state = { ...game, seed, map, sites };
      for (const site of state.sites.filter(({ kind }) => kind === 'lot' || kind === 'food')) {
        const place = placeAt(site, state);
        kinds.add(place.kind);
        const { rooms: count, thingsPerRoom, thingsOutdoors } = CONFIG.locations;
        const isLot = site.kind === 'lot';
        const range = isLot ? thingsPerRoom : thingsOutdoors;
        // One `expect` per site, since there are thousands.
        const problems: string[] = [];
        const check = (isFine: boolean, problem: string) => {
          if (!isFine) problems.push(`seed ${seed}, site ${site.id}: ${problem}`);
        };
        const most = isLot ? count.max : 1;
        check(place.rooms.length >= count.min && place.rooms.length <= most, 'number of rooms');

        place.rooms.forEach((room, index) => {
          const things = place.things.filter((thing) => thing.room === index);
          const exits = things.filter(({ kind }) => kind === 'window' || kind === 'back-door');
          const inside = things.length - exits.length;
          const spots = things.map(({ spot }) => `${spot.side} ${spot.depth} ${spot.surface}`);
          check(exits.map(({ kind }) => kind).join() === (room.secondExit ?? ''), 'second exit');
          check(inside >= range.min && inside <= range.max, 'number of things');
          check(new Set(spots).size === spots.length, 'shared spot');
          check(room.doors.every((door) => place.rooms[door]?.doors.includes(index)), 'one-way door');
          check(index === 0 || room.doors.length > 0, 'unreachable room');
        });

        const hoards = hoardsIn(state, place);
        const holders = hoards.map(({ thing }) => THINGS[place.things[thing]?.kind ?? 'window']);
        check(hoards.every(({ item }, i) => item === site.items[i]), 'items differ');
        check(new Set(hoards.map(({ thing }) => thing)).size === hoards.length, 'shared thing');
        check(holders.every(({ suits }) => suits.length > 0), 'item in an odd thing');
        expect(problems).toEqual([]);
      }
    }
    expect([...kinds].sort()).toEqual(
      ['clinic', 'farmhouse', 'food-source', 'house', 'shop', 'workshop'],
    );
  });

  it('are the same on every visit, whoever comes and whatever was done', () => {
    const first = sceneOf(act(at(bigLot.position), ENTER));
    const later = act(at(bigLot.position), ENTER, inspect(0), LEAVE, { type: 'rest' }, ENTER);
    const strip = ({ things, ...scene }: Scene) => ({
      ...scene,
      things: things.map(({ isOpened: _, isSearched: __, ...thing }) => thing),
    });
    expect(strip(sceneOf(later))).toEqual(strip(first));
    expect(placeAt(bigLot, soloGame(42))).toEqual(placeAt(bigLot));
  });

  it.each(['forest', 'field', 'beach', 'hill'] as const)('exist on ordinary %s', (terrain) => {
    const scene = sceneOf(act(at(openGround(terrain)), ENTER));
    expect(scene).toMatchObject({ placeKind: terrain, room: 0, roomKind: 'outdoors', doors: [] });
    expect(scene.things.length).toBeGreaterThanOrEqual(CONFIG.locations.thingsOutdoors.min);
  });
});

describe('moving in and out', () => {
  const inside = act(at(bigLot.position), ENTER);

  it('takes a minute each time, and opening something ten', () => {
    const cost = (action: Action, changes: Partial<Contestant> = {}) =>
      actionCost({ ...playerOf(game), ...changes }, action);
    expect([ENTER, LEAVE, go(1)].map((action) => cost(action))).toEqual([MINUTE, MINUTE, MINUTE]);
    expect(cost(inspect(0))).toBe(10 * MINUTE);
    expect(cost(inspect(0), { health: 1 })).toBe(20 * MINUTE);
    expect(cost(inspect(0), { fatigue: LIMIT })).toBe(15 * MINUTE);
  });

  it('reports each move, and shows one room at a time', () => {
    const entered = step(at(bigLot.position), ENTER);
    const place = placeOfSite(bigLot);
    expect(entered).toMatchObject({
      events: [{ type: 'entered', contestantId: 0, place, placeKind: placeAt(bigLot).kind }],
    });
    expect(playerOf(inside).location).toEqual({ place, room: 0 });
    expect(visibleScene(at(bigLot.position), 0)).toBeNull();

    const next = step(inside, go(1));
    expect(next).toMatchObject({ events: [{ type: 'changed-room', room: 1 }] });
    const [here, there] = [sceneOf(inside), sceneOf(accept(next))];
    expect(there.room).toBe(1);
    expect(there.doors).toEqual([0]);
    expect(here.things.some(({ id }) => there.things.some((other) => other.id === id))).toBe(false);

    const left = step(accept(next), LEAVE);
    expect(left).toMatchObject({ events: [{ type: 'left' }] });
    expect(playerOf(accept(left)).location).toBeNull();
    expect(playerOf(accept(left)).position).toEqual(bigLot.position);
  });

  it('allows eating, resting and sleeping inside, but not walking or scanning', () => {
    const fed = patchContestant(inside, 0, { items: [FOOD] });
    for (const action of [{ type: 'eat' }, { type: 'rest' }, { type: 'sleep', hours: 2 }] as Action[]) {
      const result = step(fed, action);
      expect(result.ok, action.type).toBe(true);
      expect(playerOf(result.state).location).not.toBeNull();
    }
    const refused: Action[] = [{ type: 'move', direction: 'north' }, { type: 'scan' }, ENTER];
    for (const action of refused) {
      expect(step(fed, action)).toEqual({ ok: false, state: fed, reason: 'in-location' });
    }
  });

  it('rejects what cannot be reached, and anything out on the map', () => {
    const elsewhere = placeAt(bigLot).things.findIndex(({ room }) => room === 1);
    const reasons = (state: GameState, actions: Action[]) =>
      actions.map((action) => {
        const result = step(state, action);
        return result.ok ? 'ok' : result.reason;
      });
    expect(reasons(inside, [inspect(elsewhere), inspect(999), inspect(-1), go(0), go(99)])).toEqual(
      new Array(5).fill('out-of-reach'),
    );
    expect(reasons(act(inside, go(1)), [go(2)])).toEqual(['out-of-reach']);
    expect(reasons(inside, [inspect(0.5), inspect('0' as never), go(Number.NaN)])).toEqual(
      new Array(3).fill('invalid-action'),
    );
    expect(reasons(at(bigLot.position), [inspect(0), go(1), LEAVE])).toEqual(
      new Array(3).fill('not-in-location'),
    );
  });

  it('is not possible at the base', () => {
    const base = sitesOf('base')[0] as Site;
    expect(step(at(base.position), ENTER)).toMatchObject({ ok: false, reason: 'locked' });
  });

  it('leads to a hidden site only once it is known', () => {
    const cache = sitesOf('cache')[0] as Site;
    expect(sceneOf(act(at(cache.position), ENTER)).placeKind).toBe('cache');
    const unaware = sceneOf(act(at(cache.position, { discovered: [] }), ENTER));
    expect(unaware.placeKind).toBe(terrainAt(game.map, cache.position));
  });
});

describe('a hidden cache', () => {
  const games = Array.from({ length: 25 }, (_, seed) => soloGame(seed));

  it('is one crate in the middle, on every island', () => {
    for (const state of games) {
      for (const site of sitesOf('cache', state)) {
        const { rooms, things } = placeAt(site, state);
        expect(rooms).toHaveLength(1);
        expect(things).toEqual([{ kind: 'crate', room: 0, spot: { side: 'middle', depth: 'far', surface: 'floor' } }]);
      }
    }
  });

  it('gives all it holds at once, even to someone exhausted in the dark', () => {
    const worst = { fatigue: LIMIT - HOUR, stats: { ...stats, survival: 1 } };
    let mostItems = 0;
    for (const state of games) {
      for (const site of sitesOf('cache', state)) {
        const night = { ...state, time: 16 * HOUR };
        const inside = act(at(site.position, worst, night), ENTER);
        const first = look(inside, 0);
        expect(first.event, `seed ${state.seed}, site ${site.id}`).toMatchObject({ found: site.items, wasOpened: false });
        expect(playerOf(first.state).items).toEqual(site.items);
        mostItems = Math.max(mostItems, site.items.length);
      }
    }
    expect(mostItems).toBeGreaterThan(1);
  });

  it('stays open and empty for whoever comes next', () => {
    const cache = sitesOf('cache')[0] as Site;
    const emptied = act(at(cache.position), ENTER, inspect(0), LEAVE);
    expect(emptied.traces[placeOfSite(cache)]).toMatchObject({
      opened: [0],
      searched: [{ thing: 0, by: 0 }],
      taken: cache.items.map((_, item) => ({ item, by: 0 })),
    });
    const next = act(at(cache.position, {}, doneByAnother(emptied)), ENTER);
    expect(sceneOf(next).things).toMatchObject([{ id: 0, isOpened: true, isSearched: false }]);
    expect(look(next, 0).event).toMatchObject({ found: [], wasOpened: true });
  });
});

describe('inspecting', () => {
  /** A lot with an item in the first room. */
  const plain = sitesOf('lot').flatMap((site) => {
    const place = placeAt(site);
    const hoard = hoardsIn(game, place).find(({ thing }) => place.things[thing]?.room === 0);
    return hoard ? [{ site, ...hoard }] : [];
  })[0] as { site: Site; item: Item; thing: number };

  it('finds what is in a thing, takes it and leaves the thing open', () => {
    const inside = act(at(plain.site.position), ENTER);
    expect(sceneOf(inside).things.every(({ isOpened }) => !isOpened)).toBe(true);
    const { state, event } = look(inside, plain.thing);
    expect(event).toMatchObject({ thing: plain.thing, found: [plain.item], wasOpened: false, pickedClean: false });
    expect(playerOf(state).items).toEqual([plain.item]);
    const opened = sceneOf(state).things.filter(({ isOpened }) => isOpened);
    expect(opened.map(({ id }) => id)).toEqual([plain.thing]);
    expect(roundTrip(state)).toStrictEqual(state);

  });

  it('is refused for what they have searched themselves, and takes no time then', () => {
    const { state } = look(act(at(plain.site.position), ENTER), plain.thing);
    const searched = sceneOf(state).things.filter(({ isSearched }) => isSearched);
    expect(searched.map(({ id }) => id)).toEqual([plain.thing]);
    expect(step(state, inspect(plain.thing))).toEqual({ ok: false, state, reason: 'already-searched' });
    const later = act(state, LEAVE, ENTER);
    expect(reasonOf(later, inspect(plain.thing))).toBe('already-searched');
  });

  it('works on what only someone else has searched, and takes its time', () => {
    const state = doneByAnother(look(act(at(plain.site.position), ENTER), plain.thing).state);
    const after = look(state, plain.thing);
    expect(after.event).toMatchObject({ found: [], wasOpened: true });
    expect(after.state.time - state.time).toBe(CONFIG.locations.inspectMinutes * MINUTE);
  });

  it('misses nothing, even when exhausted, unskilled and in the dark', () => {
    const inside = act(at(plain.site.position, { fatigue: LIMIT - HOUR, stats: { ...stats, survival: 1 } }), ENTER);
    expect(findRate({ ...inside, time: 16 * HOUR }, plain.thing)).toBe(100);
  });

  it.each(['lot', 'food'] as const)('gives everything in a thing at once in a %s', (kind) => {
    const site = { ...(sitesOf(kind)[0] as Site), items: Array.from({ length: 40 }, () => FOOD) };
    const crowded = { ...game, sites: game.sites.map((one) => (one.id === site.id ? site : one)) };
    const place = placeAt(site, crowded);
    const countIn = (thing: number) => hoardsIn(crowded, place).filter((hoard) => hoard.thing === thing).length;
    const thing = place.things.findIndex((_, id) => countIn(id) > 1);
    const { room } = place.things[thing] as { room: number };
    const state = at(site.position, { location: { place: place.id, room } }, crowded);
    expect(look(state, thing).event.found).toHaveLength(countIn(thing));
  });

  it('empties a whole building in one round, of exactly what was there', () => {
    let state = act(at(bigLot.position), ENTER);
    const { rooms, things } = placeAt(bigLot);
    for (let room = 0; room < rooms.length; room++) {
      if (room > 0) state = act(state, go(room));
      for (const { id } of sceneOf(state).things) {
        state = look({ ...state, time: 6 * HOUR }, id).state;
        state = patchContestant(state, 0, { fatigue: 0 });
      }
      if (room > 0) state = act(state, go(0));
    }
    const byType = (items: readonly { type: string }[]) => items.map(({ type }) => type).sort();
    expect(byType(playerOf(state).items)).toEqual(byType(bigLot.items));
    expect(state.traces[placeOfSite(bigLot)]?.opened).toHaveLength(things.length);
    expect(state.sites).toEqual(game.sites);
  });

  it('leaves traces for everyone, without telling who or what', () => {
    const start = at(plain.site.position);
    const two = { ...start, contestants: [playerOf(start), { ...playerOf(start), id: 1 }] };
    let state = accept(takeTurn(two, 0, ENTER));
    state = accept(takeTurn(state, 1, { type: 'rest' }));
    state = accept(takeTurn(state, 0, inspect(plain.thing)));
    state = accept(takeTurn(state, 0, { type: 'sleep', hours: 5 }));
    state = accept(takeTurn(state, 1, ENTER));
    const scene = sceneOf(state, 1);
    expect(scene.things.find(({ id }) => id === plain.thing)).toMatchObject({ isOpened: true, isSearched: false });
    expect(Object.keys(scene).sort()).toEqual(
      ['canLeave', 'doors', 'lockedDoors', 'place', 'placeKind', 'room', 'roomKind', 'secondExit', 'things'],
    );
    for (const thing of scene.things) {
      expect(Object.keys(thing).sort()).toEqual(['canHide', 'id', 'isOpened', 'isSearched', 'kind', 'spot']);
    }
  });

  it('brings hidden sites close by to light outdoors, but not from inside a building', () => {
    const { nearbyRange, discoverPercent } = CONFIG.locations;
    const forest = openGround('forest');
    const rate = (position: Position, cacheAt: Position) => {
      const cache = { ...(sitesOf('cache')[0] as Site), id: 1, position: cacheAt };
      const sites = [{ ...plain.site, id: 0 }, cache];
      const inside = act(at(position, { discovered: [] }, { ...game, sites }), ENTER);
      const { id } = sceneOf(inside).things[0] ?? { id: 0 };
      let hits = 0;
      for (let i = 0; i < 1500; i++) {
        const rng = { a: i, b: i * 7919, c: i * 104729, d: 1 };
        if (look({ ...inside, rng }, id).event.discovered.length > 0) hits++;
      }
      return hits / 15;
    };
    const near = { x: forest.x + nearbyRange, y: forest.y };
    expect(Math.abs(rate(forest, near) - discoverPercent)).toBeLessThan(4);
    expect(rate(forest, { x: near.x + 1, y: near.y })).toBe(0);
    const { x, y } = plain.site.position;
    expect(rate({ x, y }, { x: x + 1, y })).toBe(0);
  });
});

describe('open ground', () => {
  const { presentPercent, recoveryHours, spotRange } = CONFIG.forage;

  /** Go through everything on a tile once. */
  function sweep(position: Position, start: GameState): { state: GameState; clean: boolean } {
    let state = act(at(position, { fatigue: 0 }, start), ENTER);
    let clean = false;
    for (const { id } of sceneOf(state).things) {
      const result = look(state, id);
      state = result.state;
      clean ||= result.event.pickedClean;
      if (result.event.found.length > 0) break;
    }
    return { state, clean };
  }

  it.each(['forest', 'field'] as const)('holds wild food as often as configured in a %s', (terrain) => {
    const position = openGround(terrain);
    let hits = 0;
    const tries = 3000;
    for (let time = 0; time < tries; time++) {
      const id = `tile:${position.y * game.map.width + position.x}`;
      const hoards = hoardsIn({ ...game, time }, describePlace(game, id));
      expect(hoards.length).toBeLessThanOrEqual(1);
      hits += hoards.length;
    }
    expect(Math.abs((100 * hits) / tries - presentPercent[terrain])).toBeLessThan(3);
  });

  it('has its food missed at odds that follow perception', () => {
    const forest = openGround('forest');
    const inside = act(at(forest, {}, { ...game, time: 6 * HOUR }), ENTER);
    const { place } = playerOf(inside).location as { place: string };
    // Whether there is any is settled when the first search ends.
    const foodAfterSearch = (time: number) =>
      hoardsIn({ ...inside, time: time + CONFIG.locations.inspectMinutes * MINUTE }, describePlace(inside, place))[0];
    const time = Array.from({ length: 50 }, (_, i) => inside.time + i).find(foodAfterSearch) as number;
    const state = { ...inside, time };
    const thing = foodAfterSearch(time)?.thing as number;
    const unskilled = patchContestant(state, 0, { stats: { ...stats, survival: 1 } });
    expect(Math.abs(findRate(state, thing) - CONFIG.forage.findPercent)).toBeLessThan(4);
    expect(Math.abs(findRate(unskilled, thing) - CONFIG.forage.findPercent * 0.6)).toBeLessThan(4);
  });

  it('can be searched again by the same person once it has recovered', () => {
    const state = act(at(openGround('hill')), ENTER, inspect(0));
    const since = state.traces[playerOf(state).location?.place as string]?.since as number;
    const searchedAt = (time: number) => reasonOf({ ...state, time }, inspect(0));
    expect(searchedAt(since + recoveryHours * HOUR - 1)).toBe('already-searched');
    expect(searchedAt(since + recoveryHours * HOUR)).toBeNull();
    expect(sceneOf({ ...state, time: since + recoveryHours * HOUR }).things[0]).toMatchObject({ isOpened: false, isSearched: false });
  });

  it('holds nothing on beaches and hills', () => {
    for (const terrain of ['beach', 'hill'] as const) {
      expect(playerOf(sweep(openGround(terrain), game).state).items).toEqual([]);
    }
  });

  it('is used up nearby after a find, and everything there recovers later', () => {
    const forest = openGround('forest');
    let start: GameState = { ...game, time: 6 * HOUR };
    let result = sweep(forest, start);
    for (let i = 1; playerOf(result.state).items.length === 0; i++) {
      start = { ...game, time: 6 * HOUR + i };
      result = sweep(forest, start);
    }
    const { state } = result;
    expect(playerOf(state).items).toEqual([{ kind: 'food', type: 'wild-plants', owner: null }]);
    expect(state.foraged).toEqual([
      { position: forest, recoversAt: state.time + recoveryHours * HOUR },
    ]);
    expect(sweep(forest, { ...state, traces: {} }).clean).toBe(true);
    const reach = { x: forest.x + 1, y: forest.y };
    expect(spotRange).toBeGreaterThanOrEqual(1);
    expect(sweep(reach, state)).toMatchObject({ clean: true });

    const since = state.traces[playerOf(state).location?.place as string]?.since as number;
    const openedAt = (time: number) =>
      sceneOf({ ...state, time }).things.some(({ isOpened }) => isOpened);
    expect(openedAt(since + recoveryHours * HOUR - 1)).toBe(true);
    expect(openedAt(since + recoveryHours * HOUR)).toBe(false);
  });

  it('forgets old traces of open ground but keeps those of buildings', () => {
    const trace = { opened: [0], searched: [{ thing: 0, by: 0 }], taken: [], since: 0 };
    const draft = {
      ...game,
      time: recoveryHours * HOUR,
      sites: [...game.sites],
      contestants: [...game.contestants],
      contacts: [],
      fights: [],
      history: [],
      traces: { 'site:3': trace, 'tile:5000': trace, 'tile:5001': { ...trace, since: 1 } },
    };
    forgetOldTraces(draft);
    expect(Object.keys(draft.traces)).toEqual(['site:3', 'tile:5001']);
  });
});

describe('dangers inside', () => {
  const quadrant = quadrantAt(bigLot.position);
  const closing = (time: number, changes: Partial<Contestant> = {}): GameState => ({
    ...act(at(bigLot.position, changes), ENTER),
    time,
    zones: { active: [], announced: [quadrant] },
  });
  const typesOf = (state: GameState, action: Action) => {
    const result = step(state, action);
    return result.ok ? result.events.map(({ type }) => type) : [result.reason];
  };

  it.each<[string, Action, number]>([
    ['inspecting', inspect(0), 10 * MINUTE],
    ['changing room', go(1), MINUTE],
    ['leaving', LEAVE, MINUTE],
  ])('warns about and kills someone %s as the area closes', (_, action, cost) => {
    const late = closing(DAY - cost);
    expect(wouldDieInZone(late, playerOf(late), action)).toBe(true);
    expect(typesOf(late, action)).toEqual(['dawn', 'died', 'ended']);
    const inTime = closing(DAY - cost - 1);
    expect(wouldDieInZone(inTime, playerOf(inTime), action)).toBe(false);
    expect(playerOf(accept(step(inTime, action))).death).toBeNull();
  });

  it('includes a collapse, which happens on the spot', () => {
    const state = closing(DAY - 4 * HOUR, { fatigue: LIMIT - 2 * MINUTE });
    expect(wouldDieInZone(state, playerOf(state), inspect(0))).toBe(true);
    expect(typesOf(state, inspect(0))).toEqual(['inspected', 'collapsed', 'dawn', 'died', 'ended']);
  });

  it('includes hunger, and a rejected action is never deadly', () => {
    const inside = act(at(bigLot.position), ENTER);
    const starving = patchContestant(inside, 0, { health: 1, nourishedUntil: inside.time - HOUR + MINUTE });
    expect(typesOf(starving, inspect(0))).toEqual(['died', 'ended']);
    const late = closing(DAY - 1);
    expect(wouldDieInZone(late, playerOf(late), { type: 'scan' })).toBe(false);
  });
});
