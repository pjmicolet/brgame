import type { GridStance } from './building.ts';

/** Index into `GameState.contestants`. */
export type ContestantId = number;

/** Whole ticks since the start of day 1. See `CONFIG.time.ticksPerHour`. */
export type Ticks = number;

/** Tile coordinates across the whole island. `y` grows southwards. */
export interface Position {
  x: number;
  y: number;
}

export type Terrain = 'sea' | 'beach' | 'field' | 'forest' | 'hill' | 'mountain';

/** Fixed after generation. Read it with `terrainAt`. */
export interface IslandMap {
  width: number;
  height: number;
  /** One string per row, one character per tile. */
  rows: readonly string[];
}

export type ItemKind = 'food' | 'weapon' | 'tool' | 'medicine';

export type MedicineType = 'bandages' | 'medicine-kit';

export type GunType = 'pistol' | 'automatic';

/** What it takes to get off the island. There is one of each, and only the player ever takes them. */
export type EscapeItemType = 'collar-tool' | 'boat-battery' | 'boat-fuel';

export type ItemType =
  | 'bread'
  | 'tinned-food'
  | 'fruit'
  | 'wild-plants'
  | GunType
  | 'crossbow'
  | 'axe'
  | 'sickle'
  | 'knife'
  | 'bat'
  | 'frying-pan'
  | 'fork'
  | 'pot-lid'
  | 'binoculars'
  | 'torch'
  | 'rope'
  | 'whistle'
  | 'radar'
  | EscapeItemType
  /** One bunch, for every locked room of one large place. */
  | 'keys'
  | 'ammunition'
  | MedicineType;

/** All food is worth the same. Weapons matter in a fight. Binoculars, torches, ropes and whistles have no effect yet. */
export interface Item {
  kind: ItemKind;
  type: ItemType;
  /** How often it can still be fired. Only guns and crossbows have this. */
  shots?: number;
  /** Only for ammunition, which fits every gun. Never zero. */
  rounds?: number;
  /** Only for keys: the place whose doors they open. */
  place?: PlaceId;
  /** Whose starting bag this came from. Null for things found on the island. */
  owner: ContestantId | null;
}

/** The base is the locked building where everyone starts. There is exactly one, and one of each large place. */
export type SiteKind = 'lot' | 'cache' | 'food' | 'base' | LargeKind;

/** Places to walk through. `LARGE_PLACES` says what each consists of. */
export type LargeKind = 'hospital' | 'mine' | 'power-station' | 'lighthouse' | 'harbour';

/** What a large place looks like, outside and in. Several places can share one. */
export type LargeLook = 'hospital' | 'mine' | 'power-station' | 'lighthouse';

/** A tile that was given contents at generation. */
export interface Site {
  /** Index into `GameState.sites`. */
  id: number;
  kind: SiteKind;
  position: Position;
  /** What was there at the start. `GameState.traces` says what has been taken since. */
  items: readonly Item[];
  /** Only for a large place: how much others had left by the start of the run. */
  loot?: LootState;
}

export type LootState = 'full' | 'partly-emptied' | 'stripped';

/** Identifies a place that can be entered: a site, or an ordinary tile. */
export type PlaceId = string;

export type PlaceKind =
  | 'house'
  | 'shop'
  | 'clinic'
  | 'workshop'
  | 'farmhouse'
  | LargeKind
  | 'cache'
  | 'food-source'
  | 'forest'
  | 'field'
  | 'beach'
  | 'hill';

export type RoomKind = BuildingRoomKind | LargeRoomKind | 'outdoors';

/** Rooms of ordinary buildings. */
export type BuildingRoomKind =
  | 'living-room'
  | 'kitchen'
  | 'bedroom'
  | 'shop-floor'
  | 'storeroom'
  | 'waiting-room'
  | 'ward'
  | 'office'
  | 'workshop';

/** Rooms of all large places, each of which has at most one of a kind. */
export type LargeRoomKind = HospitalRoomKind | MineRoomKind | PowerStationRoomKind | LighthouseRoomKind | HarbourRoomKind;

/** Rooms of the hospital, which has exactly one of each. */
export type HospitalRoomKind =
  | 'entrance-hall'
  | 'front-corridor'
  | 'waiting-room'
  | 'ward'
  | 'pharmacy'
  | 'back-corridor'
  | 'x-ray-room'
  | 'operating-theatre'
  | 'records'
  | 'stairs'
  | 'basement-corridor'
  | 'mortuary';

export type MineRoomKind = 'mine-entrance' | 'gallery' | 'lift-cage' | 'changing-room' | 'explosives-store' | 'old-workings';

export type PowerStationRoomKind = 'gatehouse' | 'turbine-hall' | 'boiler-room' | 'control-room' | 'testing-room' | 'tool-store';

export type LighthouseRoomKind = 'porch' | 'keepers-kitchen' | 'keepers-bedroom' | 'watch-room' | 'lamp-room' | 'oil-store';

export type HarbourRoomKind = 'dunes' | 'harbour-gate' | 'harbour-yard' | 'harbour-store' | 'boat-shed' | 'barracks' | 'quay';

/** Who wrote something: people who lived here, those who prepared the game, or a contestant of the last one. */
export type Voice = 'islander' | 'staff' | 'escapee';

/** Something the player has read. */
export interface Reading {
  /** Id of the text. */
  text: string;
  room: LargeRoomKind;
}

export type ThingKind =
  | 'window'
  | 'back-door'
  | 'papers'
  | 'cupboard'
  | 'shelf'
  | 'fridge'
  | 'drawers'
  | 'sink'
  | 'table'
  | 'bed'
  | 'wardrobe'
  | 'sofa'
  | 'cabinet'
  | 'desk'
  | 'counter'
  | 'crate'
  | 'sacks'
  | 'toolbox'
  | 'workbench'
  | 'curtain'
  | 'bush'
  | 'fallen-log'
  | 'tracks'
  | 'disturbed-earth'
  | 'hollow-tree'
  | 'undergrowth'
  | 'tall-grass'
  | 'stone-pile'
  | 'ditch'
  | 'scarecrow'
  | 'fruit-tree'
  | 'driftwood'
  | 'rock-pool'
  | 'seaweed'
  | 'boulder'
  | 'burrow';

/** Roughly where something is in a scene, as seen on coming in. No two in a room share a spot. */
export interface Spot {
  side: 'left' | 'middle' | 'right';
  depth: 'near' | 'far';
  surface: 'wall' | 'floor';
}

/** Which place a contestant is in, and which of its rooms. */
export interface Location {
  place: PlaceId;
  room: number;
  /** In a large place: the room they came from, and when. Not there for whoever has only just come in. */
  cameFrom?: { room: number; at: Ticks };
  /** In a large place, only for the player: NPCs are in a room, but nowhere in particular. */
  stance?: GridStance;
  /** In a large place: what it looked like when they came in. */
  signs?: LootState;
}

/** What people have done to a place. Not for the UI, which has `visibleScene`. */
export interface Trace {
  /** Ids of things that were opened. */
  opened: readonly number[];
  /** Who has been through which of them during the run. */
  searched: readonly { thing: number; by: ContestantId }[];
  /** Which of the items were taken, as indexes, and by whom. */
  taken: readonly { item: number; by: ContestantId }[];
  /** When the first thing was opened. Open ground recovers some time after. */
  since: Ticks;
}

export interface VisibleThing {
  /** Stays the same on every visit. For the `inspect` action. */
  id: number;
  kind: ThingKind;
  spot: Spot;
  /** Someone has been through it, perhaps this contestant. */
  isOpened: boolean;
  /** This contestant has been through it themselves, so they can't inspect it again. */
  isSearched: boolean;
  /** Could be hidden in or behind. No effect yet. */
  canHide: boolean;
}

/** What a contestant can see of the place they are in: one room, but not what is inside things. */
export interface Scene {
  place: PlaceId;
  placeKind: PlaceKind;
  /** Room 0 is the one people come in by. */
  room: number;
  roomKind: RoomKind;
  /** Rooms that can be reached from this one with the `go` action. */
  doors: readonly number[];
  /** Rooms behind a door of this one that is locked. See `open-door`. */
  lockedDoors: readonly number[];
  /** Another way out of the building, also among the things. No effect yet. */
  secondExit: 'window' | 'back-door' | null;
  /** Whether the `leave` action works from this room. */
  canLeave: boolean;
  things: readonly VisibleThing[];
}

/** What a contestant can know about a site from the outside. */
export type VisibleSite = Pick<Site, 'id' | 'kind' | 'position'>;

/** Ground near here has no food to forage until it recovers. */
export interface ForagedSpot {
  position: Position;
  recoversAt: Ticks;
}
