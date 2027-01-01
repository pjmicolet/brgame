import { describe, expect, it } from 'vitest';
import {
  CONFIG,
  isWalkable,
  quadrantAt,
  readingsView,
  simulateGame,
  step,
  terrainAt,
  visibleScene,
  walkView,
  type GameState,
  type LargeKind,
  type LootState,
  type Mind,
  type Site,
} from '../../src/sim/index.ts';
import { waysToOpen } from '../../src/sim/break-in.ts';
import { tilesWhere, toPosition } from '../../src/sim/grid.ts';
import { HOSPITAL_ROOMS } from '../../src/sim/hospital.ts';
import { generateIsland } from '../../src/sim/island.ts';
import { createItem } from '../../src/sim/items.ts';
import { stockLargePlace } from '../../src/sim/large-loot.ts';
import { isLarge, LARGE_PLACES, largeKinds } from '../../src/sim/large-places.ts';
import { placeLargePlaces } from '../../src/sim/large-sites.ts';
import { createKeys } from '../../src/sim/locks.ts';
import { distance } from '../../src/sim/map.ts';
import { soundBreakIn } from '../../src/sim/noises.ts';
import { decide, viewOf } from '../../src/sim/npc.ts';
import { describePlace, hoardsIn, placeOfSite } from '../../src/sim/places.ts';
import { placeTexts } from '../../src/sim/readings.ts';
import { middleOf } from '../../src/sim/regions.ts';
import { createRng } from '../../src/sim/rng.ts';
import { sparedZones } from '../../src/sim/zones.ts';
import { deepFreeze, FOOD, patchContestant, perform, playerOf, soloGame, unlocked, WELL_FED } from './helpers.ts';
import { addMill, MILL, MILL_ROOMS } from './mill.ts';
import { HERE, person, scene, type Changes } from './people.ts';

const range = (count: number) => Array.from({ length: count }, (_, i) => i);
const WITHOUT_MILL = range(100).map(generateIsland);
addMill();
const ISLANDS = range(100).map(generateIsland);

const siteOf = ({ sites }: { sites: readonly Site[] }, kind: LargeKind) => sites.find((site) => site.kind === kind) as Site;
const placeIn = (state: GameState, kind: LargeKind) => describePlace(state, placeOfSite(siteOf(state, kind)));
const mean = (values: readonly number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;
const areaOf = ({ position }: Pick<Site, 'position'>) => quadrantAt(position);

it('texts have ids that no other place uses', () => {
  const ids = largeKinds().flatMap((kind) => LARGE_PLACES[kind].texts.all.map(({ id }) => id));
  expect(new Set(ids).size).toBe(ids.length);
});

it('stand nearer the middle than most land, still apart, except for the harbour', () => {
  const gaps = new Map<LargeKind, number[]>(largeKinds().map((kind) => [kind, []]));
  const landGaps: number[] = [];
  ISLANDS.forEach(({ map, sites }, seed) => {
    const land = tilesWhere((tile) => isWalkable(terrainAt(map, toPosition(tile))));
    const middle = middleOf(land);
    landGaps.push(mean(land.map((tile) => distance(toPosition(tile), middle))));
    const large = sites.filter(({ kind }) => isLarge(kind) && kind !== MILL);
    for (const { kind, position } of large) gaps.get(kind as LargeKind)?.push(distance(position, middle));
    for (const one of large) {
      const others = large.filter(({ id }) => id !== one.id).map(({ position }) => distance(position, one.position));
      expect(Math.min(...others), `seed ${seed}, ${one.kind}`).toBeGreaterThanOrEqual(CONFIG.sites.largeSpacing);
    }
  });
  const gapOf = (kind: LargeKind) => mean(gaps.get(kind) ?? []);
  for (const kind of ['hospital', 'mine', 'power-station'] as const) expect(gapOf(kind), kind).toBeLessThan(mean(landGaps));
  // Both stand on a beach.
  expect(gapOf('lighthouse')).toBeLessThan(gapOf('harbour') - 5);
});

describe('an island with one more large place', () => {
  it('has one of each, away from the base and from other sites', () => {
    for (const island of ISLANDS) {
      const large = island.sites.filter(({ kind }) => isLarge(kind));
      expect(large.map(({ kind }) => kind)).toEqual(largeKinds());
      for (const site of large) {
        expect(areaOf(site)).not.toEqual(quadrantAt(island.start));
        expect(island.sites.filter(({ position }) => position.x === site.position.x && position.y === site.position.y)).toEqual([site]);
      }
    }
  });

  it('is otherwise the same as without it', () => {
    ISLANDS.forEach(({ sites, ...island }, seed) => {
      expect({ ...island, sites: sites.filter(({ kind }) => kind !== MILL) }).toEqual(WITHOUT_MILL[seed]);
    });
  });

  it('keeps the areas of all open for the first days', () => {
    ISLANDS.forEach(({ sites }) => {
      const spared = sparedZones(sites, CONFIG.zones.largePlaceOpenDays);
      for (const kind of largeKinds()) expect(spared).toContainEqual(areaOf(siteOf({ sites }, kind)));
      expect(sparedZones(sites, CONFIG.zones.largePlaceOpenDays + 1)).toEqual([]);
    });
  });

  it('can be lived on to the end', { timeout: 60_000 }, () => {
    const { history, outcome, sites } = deepFreeze(simulateGame(3));
    expect(outcome).not.toBeNull();
    for (const { site } of history.filter(({ visit }) => visit)) expect(isLarge((sites[site as number] as Site).kind)).toBe(true);
  });
});

const SEED = 1;
const GAME = patchContestant(soloGame(SEED), 0, { departsAt: 0, ...WELL_FED });

/** The player goes into a large place, from outside wherever they are. */
const enter = (state: GameState, kind: LargeKind): GameState =>
  perform(patchContestant(state, 0, { position: siteOf(state, kind).position, location: null }), { type: 'enter' }).state;
const goTo = (state: GameState, room: number): GameState => perform(state, { type: 'go', room }).state;
const HOSPITAL_WARD = HOSPITAL_ROOMS.indexOf('ward');
const roomSeen = (state: GameState) => {
  const seen = visibleScene(state, 0);
  return seen && [seen.placeKind, seen.roomKind];
};

describe('the player', () => {
  it('walks through one after another', () => {
    const inHospital = goTo(enter(GAME, 'hospital'), HOSPITAL_WARD);
    expect(roomSeen(inHospital)).toEqual(['hospital', 'ward']);
    const outside = perform(inHospital, { type: 'leave' }).state;
    expect(roomSeen(outside)).toBeNull();
    const inMill = goTo(enter(outside, MILL), MILL_ROOMS.ward);
    expect(roomSeen(inMill)).toEqual([MILL, 'ward']);
    expect(roomSeen(perform(inMill, { type: 'leave' }).state)).toBeNull();
  });

  it('sees the plan and the look of the one they are in', () => {
    const view = walkView(enter(GAME, MILL));
    expect(view).toMatchObject({ look: 'hospital', signs: 'full' });
    expect(view?.floorPlan.legend).toEqual(LARGE_PLACES[MILL].plan.legend);
    expect(walkView(enter(GAME, 'hospital'))?.floorPlan.legend).toEqual(LARGE_PLACES.hospital.plan.legend);
  });

  it('reads what belongs to each', () => {
    let state = unlocked(GAME);
    const kinds = largeKinds().filter((kind) => LARGE_PLACES[kind].texts.all.length > 0);
    for (const kind of kinds) {
      const { things } = placeIn(state, kind);
      const [thing] = [...placeTexts(SEED, kind, things).keys()] as [number];
      state = goTo(enter(state, kind), things[thing]?.room as number);
      state = perform(state, { type: 'inspect', thing }).state;
      state = perform(state, { type: 'leave' }).state;
    }
    expect(readingsView(state).map(({ placeKind }) => placeKind)).toEqual(kinds);
  });
});

describe('locked rooms', () => {
  const lockedIn = (state: GameState, kind: LargeKind) => placeIn(state, kind).rooms.flatMap(({ lockedDoors }) => lockedDoors);
  const withKeysOf = (kind: LargeKind) => {
    const inMill = enter(GAME, MILL);
    return patchContestant(inMill, 0, { items: [createKeys(placeOfSite(siteOf(inMill, kind)))] });
  };
  const unlock = { type: 'open-door', room: MILL_ROOMS.records, way: 'unlock', tool: 'keys' } as const;

  it('each have keys in their own place', () => {
    for (const kind of largeKinds().filter((one) => LARGE_PLACES[one].locks.rooms.length > 0)) {
      const place = placeIn(GAME, kind);
      const keys = hoardsIn(GAME, place).flatMap(({ item }) => (item.type === 'keys' ? [item.place] : []));
      expect(keys).toEqual([place.id]);
    }
  });

  it('open only with the keys of that place', () => {
    const waysWith = (kind: LargeKind) => waysToOpen(playerOf(withKeysOf(kind)), MILL_ROOMS.records).map(({ way }) => way);
    expect(waysWith(MILL)).toContain('unlock');
    expect(waysWith('hospital')).not.toContain('unlock');
    expect(step(withKeysOf('hospital'), unlock).ok).toBe(false);
  });

  it('stay locked in the other place once one has been opened', () => {
    const { state } = perform(withKeysOf(MILL), unlock);
    expect(lockedIn(state, MILL)).toEqual([]);
    expect(lockedIn(state, 'hospital')).toEqual(lockedIn(GAME, 'hospital'));
    expect(lockedIn(GAME, 'hospital')).not.toEqual([]);
  });
});

describe('an NPC', () => {
  const FOODS = [FOOD, FOOD, FOOD, FOOD];
  const site = (id: number, kind: LargeKind, tiles: number, loot: LootState = 'full'): Site =>
    ({ id, kind, position: { x: HERE.x + tiles, y: HERE.y }, ...stockLargePlace(SEED, kind, loot) });
  /** Person 1 in a meadow, with the mill nearby and the hospital a little further on. */
  const meadow = (changes: Changes) => {
    const draft = scene([person(1, { discovered: [0, 1], items: FOODS, ...changes })], { position: { x: 5, y: 5 } });
    draft.sites = [site(0, 'hospital', 6), site(1, MILL, 3)];
    return draft;
  };
  const mindOf = (state: GameState) => state.contestants[1]?.mind as Mind;
  const visitChosen = (state: GameState) => decide(viewOf(state, 1), mindOf(state), createRng(1, 0)).mind.visit;

  it('who is hurt goes where there may be medicine, even if it is further', () => {
    expect(visitChosen(meadow({ health: 40 }))).toMatchObject({ kind: 'medicine', site: 0 });
  });

  it('who wants to look around goes to the nearest', () => {
    expect(visitChosen(meadow({ traits: { bold: 90 } }))).toMatchObject({ kind: 'look-around', site: 1 });
  });

  it('who has given up on one still goes to the other', () => {
    expect(visitChosen(meadow({ traits: { bold: 90 }, mind: { finishedSites: [1] } }))).toMatchObject({ kind: 'look-around', site: 0 });
  });

  it('who has been in one looks around in another next', () => {
    expect(visitChosen(meadow({ traits: { bold: 90 }, mind: { visitedAt: { 1: 0 } } }))).toMatchObject({ kind: 'look-around', site: 0 });
  });

  it('does not take a noise from one place for one in the same room of another', () => {
    const draft = meadow({ location: { place: placeOfSite({ id: 0 }), room: 0, signs: 'full' }, items: [createItem('axe')] });
    const listener = person(2, { location: { place: placeOfSite({ id: 1 }), room: 0, signs: 'full' } });
    draft.contestants.push(listener);
    const action = { type: 'open-door', room: MILL_ROOMS.records, way: 'break', tool: 'axe' } as const;
    soundBreakIn(draft, 1, action, [{ type: 'tried-door', contestantId: 1, room: action.room, way: 'break', outcome: 'failed', broke: null }]);
    expect(draft.contestants[2]?.mind?.noise).toBeUndefined();
  });
});

it('stand in sight of the base only on an island that has no other room', () => {
  const { map } = generateIsland(SEED);
  const base = { x: 15, y: 40 };
  const row = (from: number, to: number) => Array.from({ length: to - from }, (_, i) => base.y * map.width + from + i);
  const { largeSeenFrom } = CONFIG.sites;
  const gapsOn = (tiles: readonly number[]) => placeLargePlaces(SEED, map, tiles, [], base).map(({ position }) => distance(position, base));
  const roomy = gapsOn(row(16, 16 + largeSeenFrom + 10));
  expect(Math.min(...roomy)).toBeGreaterThan(largeSeenFrom);
  const cramped = gapsOn(row(16, 15 + largeSeenFrom));
  expect(cramped).toHaveLength(largeKinds().length);
  expect(Math.max(...cramped)).toBeLessThanOrEqual(largeSeenFrom);
});
