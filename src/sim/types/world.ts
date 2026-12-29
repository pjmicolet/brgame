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

export type ItemKind = 'food' | 'weapon' | 'tool';

export type ItemType =
  | 'bread'
  | 'tinned-food'
  | 'fruit'
  | 'wild-plants'
  | 'gun'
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
  | 'radar';

/** All food is worth the same. Weapons matter in a fight. Of the tools, only the radar has an effect yet. */
export interface Item {
  kind: ItemKind;
  type: ItemType;
  /** How often it can still be fired. Only guns and crossbows have this. */
  shots?: number;
  /** Whose starting bag this came from. Null for things found on the island. */
  owner: ContestantId | null;
}

/** The base is the locked building where everyone starts. There is exactly one, and one hospital. */
export type SiteKind = 'lot' | 'cache' | 'food' | 'base' | 'hospital';

/** A tile that was given contents at generation. */
export interface Site {
  /** Index into `GameState.sites`. */
  id: number;
  kind: SiteKind;
  position: Position;
  /** What was there at the start. `GameState.traces` says what has been taken since. */
  items: readonly Item[];
}

/** Identifies a place that can be entered: a site, or an ordinary tile. */
export type PlaceId = string;

export type PlaceKind =
  | 'house'
  | 'shop'
  | 'clinic'
  | 'workshop'
  | 'farmhouse'
  | 'hospital'
  | 'cache'
  | 'food-source'
  | 'forest'
  | 'field'
  | 'beach'
  | 'hill';

export type RoomKind = BuildingRoomKind | HospitalRoomKind | 'outdoors';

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
}

/** What people have done to a place. Not for the UI, which has `visibleScene`. */
export interface Trace {
  /** Ids of things that were opened. */
  opened: readonly number[];
  /** Which of the items were taken, as indexes. */
  taken: readonly number[];
  /** When the first thing was opened. Open ground recovers some time after. */
  since: Ticks;
}

export interface VisibleThing {
  /** Stays the same on every visit. For the `inspect` action. */
  id: number;
  kind: ThingKind;
  spot: Spot;
  /** Someone has been through it, perhaps this contestant. It can still be inspected again. */
  isOpened: boolean;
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
  /** Another way out of the building, also among the things. No effect yet. */
  secondExit: 'window' | 'back-door' | null;
  /** Whether the `leave` action works from this room. */
  canLeave: boolean;
  /** Where this room is on the floor plan. Null for places too small to have one. */
  floorPlan: PlanRoom | null;
  things: readonly VisibleThing[];
}

/**
 * One room on the floor plan of a large place. Lengths are in units of the plan, and positions can
 * be halves. `y` grows towards the front of the building. All floors use the same coordinates.
 */
export interface PlanRoom {
  /** 0 is the ground floor and -1 the basement. */
  floor: number;
  x: number;
  y: number;
  width: number;
  height: number;
  /** In the same order as `Scene.doors`. */
  doors: readonly PlanDoor[];
  /** The door to the outside, if this room has one. */
  exit: Position | null;
}

export interface PlanDoor {
  /** For the `go` action. */
  room: number;
  /** In the middle of the wall the rooms share, or on the stairs. */
  position: Position;
  /** Whether it leads to another floor. */
  stairs: 'up' | 'down' | null;
}

/** What a contestant can know about a site from the outside. */
export type VisibleSite = Pick<Site, 'id' | 'kind' | 'position'>;

/** Ground near here has no food to forage until it recovers. */
export interface ForagedSpot {
  position: Position;
  recoversAt: Ticks;
}
