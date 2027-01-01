import type { Building } from './building.ts';
import { hoursToTicks } from './clock.ts';
import { CONFIG } from './config.ts';
import {
  BUILDINGS,
  ROOMS,
  SCENERY,
  THINGS,
  type BuildingKind,
  type OutdoorKind,
  type RoomPlan,
} from './furniture.ts';
import { toPosition } from './grid.ts';
import { createItem, ESCAPE_ITEM_STREAMS } from './items.ts';
import { isPickedClean, isVisibleTo } from './knowledge.ts';
import { drawLootSpots, layOutLargePlace } from './large-building.ts';
import { isLarge, LARGE_PLACES, largeRng } from './large-places.ts';
import { createKeys, drawOpenSpot, lockedRooms } from './locks.ts';
import { siteAt, terrainAt } from './map.ts';
import { between, deriveRng, nextInt, RNG_STREAM, shuffle, type Rng } from './rng.ts';
import { spotsOn, takeSpots } from './spots.ts';
import type {
  BuildingRoomKind,
  Contestant,
  ContestantId,
  Door,
  DraftState,
  GameState,
  GridSpot,
  Item,
  LargeKind,
  PlaceId,
  PlaceKind,
  PlanFurniture,
  RoomKind,
  Scene,
  Site,
  Spot,
  ThingKind,
  Trace,
} from './types.ts';

/**
 * Places that can be searched. What a place looks like is worked out from the seed whenever it is
 * needed, so it never changes. The state only keeps traces: what was opened and what was taken.
 */

type SecondExit = 'window' | 'back-door' | null;

export interface Room {
  kind: RoomKind;
  /** Other rooms that can be reached from here. */
  doors: readonly number[];
  /** Other rooms behind a door that is locked. Only in a large place. */
  lockedDoors: readonly number[];
  secondExit: SecondExit;
  /** Whether people can go straight outside from here. */
  canLeave: boolean;
}

/** Something to inspect. Its id is its index in `Place.things`. */
export interface Thing {
  kind: ThingKind;
  room: number;
  spot: Spot;
  /** The tile it stands on, in a place with a `building`. */
  at?: GridSpot;
  /** What it is in the plan of that building, which tells an operating table from a table. */
  furniture?: PlanFurniture['kind'];
}

export interface Place {
  id: PlaceId;
  kind: PlaceKind;
  /** Null for open ground, which has no fixed contents. */
  site: Site | null;
  /** Only in a large place: what the player walks through tile by tile. */
  building?: Building;
  rooms: readonly Room[];
  things: readonly Thing[];
}

/** An item in a place, and where. */
export interface Hoard {
  item: Item;
  thing: number;
}

const SITE = 'site:';
const TILE = 'tile:';
const numberIn = (id: PlaceId): number => Number(id.slice(id.indexOf(':') + 1));

export const isOpenGround = (id: PlaceId): boolean => id.startsWith(TILE);
export const placeOfSite = (site: Pick<Site, 'id'>): PlaceId => `${SITE}${site.id}`;

/** The building a contestant is inside, or null if they are outdoors, searching or not. */
export function buildingOf(state: GameState, { location }: Contestant): PlaceId | null {
  if (!location || isOpenGround(location.place)) return null;
  const { kind } = state.sites[numberIn(location.place)] as Site;
  return kind === 'lot' || isLarge(kind) ? location.place : null;
}

/** The place a contestant would enter where they stand. A hidden site counts once they know it. */
export function placeHere(state: GameState, contestant: Contestant): PlaceId {
  const { x, y } = contestant.position;
  const site = siteAt(state.sites, contestant.position);
  if (site && isVisibleTo(contestant, site)) return placeOfSite(site);
  return `${TILE}${y * state.map.width + x}`;
}

export function describePlace(state: GameState, id: PlaceId): Place {
  const number = numberIn(id);
  if (!isOpenGround(id)) {
    const site = state.sites[number] as Site;
    const rng = deriveRng(state.seed, RNG_STREAM.siteLayout, number);
    if (site.kind === 'lot') return { id, site, ...layOutBuilding(rng) };
    if (isLarge(site.kind)) return { id, site, ...layOutLargePlace(site.kind, rng, lockedRooms(state, site)) };
    if (site.kind === 'cache') return { id, site, ...CACHE };
    return { id, site, ...layOutScenery(rng, 'food-source') };
  }
  const terrain = terrainAt(state.map, toPosition(number));
  if (terrain === 'sea' || terrain === 'mountain') throw new Error(`Nobody can be at ${id}`);
  const rng = deriveRng(state.seed, RNG_STREAM.tileLayout, number);
  return { id, site: null, ...layOutScenery(rng, terrain) };
}

export type Layout = Pick<Place, 'kind' | 'building' | 'rooms' | 'things'>;

function layOutBuilding(rng: Rng): Layout {
  const { rooms: range, secondExitPercent, thingsPerRoom } = CONFIG.locations;
  const kinds = Object.keys(BUILDINGS) as BuildingKind[];
  const kind = kinds[nextInt(rng, kinds.length)] as BuildingKind;
  const [entrance, ...others] = BUILDINGS[kind];
  shuffle<BuildingRoomKind>(rng, others);
  const count = between(rng, range.min, Math.min(range.max, others.length + 1));
  const roomKinds: BuildingRoomKind[] = [entrance, ...others.slice(0, count - 1)];
  const inner = roomKinds.map((_, room) => room).slice(1);

  const things: Thing[] = [];
  const rooms = roomKinds.map((roomKind, room): Room => {
    const hasExit = nextInt(rng, 100) < secondExitPercent;
    const secondExit = hasExit ? (nextInt(rng, 2) === 0 ? 'window' : 'back-door') : null;
    things.push(...furnish(rng, ROOMS[roomKind], thingsPerRoom, room, secondExit));
    return { kind: roomKind, doors: room === 0 ? inner : [0], lockedDoors: [], secondExit, canLeave: true };
  });
  return { kind, rooms, things };
}

const OUTDOORS: Room = { kind: 'outdoors', doors: [], lockedDoors: [], secondExit: null, canLeave: true };

const CACHE: Layout = {
  kind: 'cache',
  rooms: [OUTDOORS],
  things: [{ kind: 'crate', room: 0, spot: { side: 'middle', depth: 'far', surface: 'floor' } }],
};

function layOutScenery(rng: Rng, kind: OutdoorKind): Layout {
  const things = furnish(rng, SCENERY[kind], CONFIG.locations.thingsOutdoors, 0, null);
  return { kind, rooms: [OUTDOORS], things };
}

/** Pick the things in a room and give each a spot of its own. */
function furnish(
  rng: Rng,
  { has, mayHave }: RoomPlan,
  range: { min: number; max: number },
  room: number,
  secondExit: SecondExit,
): Thing[] {
  const extras = [...mayHave];
  shuffle(rng, extras);
  const kinds: ThingKind[] = [...has, ...extras].slice(0, between(rng, range.min, range.max));
  if (secondExit) kinds.push(secondExit);

  const wall = spotsOn('wall');
  const floor = spotsOn('floor');
  shuffle(rng, wall);
  shuffle(rng, floor);
  const spots = takeSpots(kinds, wall, floor);
  return kinds.map((kind, i) => ({ kind, room, spot: spots[i] as Spot }));
}

/** Every way out of the room of a large place that someone is in, or null if they are anywhere else. */
export function doorsFrom(state: GameState, { location }: Contestant): Door[] | null {
  if (!location || isOpenGround(location.place)) return null;
  const { building, rooms } = describePlace(state, location.place);
  const room = rooms[location.room];
  return building && room ? [...(room.canLeave ? ['outside' as const] : []), ...room.doors] : null;
}

/** Whether the walls of a large place are between two people. Its rooms all share a tile. */
export function isInOtherRoom(state: GameState, a: Contestant, b: Contestant): boolean {
  if (doorsFrom(state, a) === null && doorsFrom(state, b) === null) return false;
  return a.location?.place !== b.location?.place || a.location?.room !== b.location?.room;
}

/** The rooms to pass through to get back to the entrance, which is the last. Empty in the entrance itself. */
export function wayBack({ rooms }: Place, from: number): number[] {
  const next = new Map([[0, 0]]);
  // Maps iterate over entries added during the loop, so this visits every room, nearest first.
  for (const room of next.keys()) {
    rooms.forEach(({ doors }, other) => {
      if (doors.includes(room) && !next.has(other)) next.set(other, room);
    });
  }
  const way: number[] = [];
  for (let room = from; room !== 0 && next.has(room); ) {
    room = next.get(room) as number;
    way.push(room);
  }
  return way;
}

/** What has been done to a place, if anything. Open ground recovers after a while. */
export function traceOf(state: GameState, place: PlaceId): Trace | null {
  const trace = state.traces[place];
  return trace && !hasRecovered(place, trace, state.time) ? trace : null;
}

export const isOpened = (trace: Trace | null, thing: number): boolean => trace?.opened.includes(thing) ?? false;

/** Whether someone has been through a thing themselves. */
export const hasSearched = (trace: Trace | null, id: ContestantId, thing: number): boolean =>
  trace?.searched.some((one) => one.thing === thing && one.by === id) ?? false;

const hasRecovered = (place: PlaceId, trace: Trace, time: number): boolean =>
  isOpenGround(place) && time >= trace.since + hoursToTicks(CONFIG.forage.recoveryHours);

/** Drop traces that no longer matter. */
export function forgetOldTraces(draft: DraftState): void {
  for (const [place, trace] of Object.entries(draft.traces)) {
    if (hasRecovered(place, trace, draft.time)) delete draft.traces[place];
  }
}

/** Everything that was ever in a place, in a fixed order. `Trace.taken` refers to these by index. */
export function hoardsIn(state: GameState, place: Place): Hoard[] {
  return place.site ? hoardsAtSite(state, place, place.site) : wildFood(state, place);
}

/** Outside a cache, each item gets a thing of its own, as far as there are enough, and one that suits it. */
function hoardsAtSite(state: GameState, { id, things }: Place, site: Site): Hoard[] {
  if (site.kind === 'cache') return site.items.map((item) => ({ item, thing: 0 }));
  const rng = deriveRng(state.seed, RNG_STREAM.siteContents, site.id);
  if (isLarge(site.kind)) {
    const spots = drawLootSpots(rng, site.kind, site.items, things);
    const loot = site.items.map((item, i) => ({ item, thing: spots[i] as number }));
    return [...loot, ...fixturesOf(state.seed, site.kind, id, things, spots)];
  }
  const free = things.flatMap(({ kind }, id) => (THINGS[kind].suits.length > 0 ? [id] : []));
  shuffle(rng, free);
  return site.items.map((item) => {
    const suits = (id: number) => THINGS[(things[id] as Thing).kind].suits.includes(item.kind);
    const index = Math.max(0, free.findIndex(suits));
    const thing = free[index] as number;
    if (free.length > 1) free.splice(index, 1);
    return { item, thing };
  });
}

/** What a large place has in every run, whatever others took: its keys, and what it has of the `EscapeItemType`s. */
function fixturesOf(seed: number, kind: LargeKind, place: PlaceId, things: readonly Thing[], taken: readonly number[]): Hoard[] {
  const { locks, escapeItems = [] } = LARGE_PLACES[kind];
  const spots = [...taken];
  const put = (item: Item, stream: number): Hoard => {
    const thing = drawOpenSpot(largeRng(seed, stream, kind), kind, things, spots);
    spots.push(thing);
    return { item, thing };
  };
  return [
    ...(locks.rooms.length > 0 ? [put(createKeys(place), RNG_STREAM.largeKeys)] : []),
    ...escapeItems.map((type) => put(createItem(type), ESCAPE_ITEM_STREAMS[type])),
  ];
}

/** Open ground has food in at most one thing, and this differs each time it has grown back. */
function wildFood(state: GameState, { id, kind, things }: Place): Hoard[] {
  if (kind !== 'forest' && kind !== 'field') return [];
  if (isPickedClean(state, toPosition(numberIn(id)))) return [];
  const since = traceOf(state, id)?.since ?? state.time;
  const rng = deriveRng(state.seed, RNG_STREAM.wildFood, numberIn(id), since);
  if (nextInt(rng, 100) >= CONFIG.forage.presentPercent[kind]) return [];
  return [{ item: createItem('wild-plants'), thing: nextInt(rng, things.length) }];
}

/** Everything a contestant can see from where they are in a place, or null out on the map. */
export function visibleScene(state: GameState, id: ContestantId): Scene | null {
  const location = state.contestants[id]?.location;
  if (!location) return null;
  const { place, room } = location;
  const { kind: placeKind, rooms, things } = describePlace(state, place);
  const { kind: roomKind, doors, lockedDoors, secondExit, canLeave } = rooms[room] as Room;
  const trace = traceOf(state, place);
  const inRoom = things.flatMap(({ kind, spot, room: itsRoom }, thing) =>
    itsRoom === room
      ? [{ id: thing, kind, spot, isOpened: isOpened(trace, thing), isSearched: hasSearched(trace, id, thing), canHide: THINGS[kind].canHide }]
      : [],
  );
  return { place, placeKind, room, roomKind, doors, lockedDoors, secondExit, canLeave, things: inRoom };
}
