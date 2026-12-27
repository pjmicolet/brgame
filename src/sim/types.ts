import type { Rng } from './rng.ts';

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
  | 'whistle';

/** All food is worth the same. Weapons and tools have no effect yet. */
export interface Item {
  kind: ItemKind;
  type: ItemType;
  /** Whose starting bag this came from. Null for things found on the island. */
  owner: ContestantId | null;
}

/** The base is the locked building where everyone starts. There is exactly one. */
export type SiteKind = 'lot' | 'cache' | 'food' | 'base';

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
  | 'cache'
  | 'food-source'
  | 'forest'
  | 'field'
  | 'beach'
  | 'hill';

export type RoomKind =
  | 'living-room'
  | 'kitchen'
  | 'bedroom'
  | 'shop-floor'
  | 'storeroom'
  | 'waiting-room'
  | 'ward'
  | 'office'
  | 'workshop'
  | 'outdoors';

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
  things: readonly VisibleThing[];
}

/** What a contestant can know about a site from the outside. */
export type VisibleSite = Pick<Site, 'id' | 'kind' | 'position'>;

/** Ground near here has no food to forage until it recovers. */
export interface ForagedSpot {
  position: Position;
  recoversAt: Ticks;
}

export type Direction = 'north' | 'east' | 'south' | 'west';

export type Action =
  /** Walk one tile. */
  | { type: 'move'; direction: Direction }
  /** Go into the place on this tile, to search it: a building, or a spot outdoors. */
  | { type: 'enter' }
  /** Look through one thing in this room. See `visibleScene`. */
  | { type: 'inspect'; thing: number }
  /** Go through a door to another room. */
  | { type: 'go'; room: number }
  /** Back out onto the map, from any room. */
  | { type: 'leave' }
  /** TEMPORARY: one hour of searching from the map. Replaced by the four above. */
  | { type: 'search' }
  /** Look for hidden sites from a distance. */
  | { type: 'scan' }
  | { type: 'rest' }
  /** Use up one item of food. */
  | { type: 'eat' }
  /** `hours` is how long it would take at full health. */
  | { type: 'sleep'; hours: number };

/** What a contestant is busy with. Its effects apply when it ends, so it can be interrupted. */
export interface Activity {
  action: Action;
  startedAt: Ticks;
  endsAt: Ticks;
}

export interface Stats {
  conversation: number;
  fighting: number;
  survival: number;
}

/** A disarmed collar is not affected by kill zones or by the detonation at the end. */
export type Collar = 'live' | 'disarmed';

export type DeathCause = 'kill-zone' | 'detonation' | 'hunger';

export interface Death {
  cause: DeathCause;
  time: Ticks;
}

export type Sex = 'female' | 'male';

export interface Name {
  given: string;
  family: string;
}

export type TieKind = 'family' | 'partner' | 'ex' | 'friend' | 'coworker' | 'rival';

/** A relation to another contestant, who always has the same tie back. */
export interface Tie {
  kind: TieKind;
  with: ContestantId;
}

/** How an NPC tends to act. See `CONFIG.npc.temperaments`. */
export type Temperament = 'cautious' | 'bold' | 'restless';

/** What an NPC remembers and intends. Sim internal. */
export interface Mind {
  temperament: Temperament;
  /** Steps left to where they are going, one letter each: n, e, s or w. */
  route: string;
  /** Whether they missed which areas close next, and the dawn until which that holds. */
  announcement: { isMissed: boolean; until: Ticks };
  /** How long to wait outside the base for a friend. Null before leaving it. */
  lingerUntil: Ticks | null;
  /** Whether they have left the surroundings of the base in a direction of their own. */
  hasScattered: boolean;
  /** How the search they just finished went. Null after anything else. */
  searched: { found: boolean; pickedClean: boolean } | null;
  /** Rooms of the place they are in that they are done with. */
  finishedRooms: readonly number[];
  /** The last few areas that they foraged and will not go back to, oldest first. */
  foraged: readonly { position: Position; range: number }[];
  /** Ids of sites they have given up on. */
  finishedSites: readonly number[];
  /** Where to look for a friend they were with. */
  friendSeenAt: Position | null;
}

/** Two contestants coming within `CONFIG.contact.distance`. One approach is recorded once. */
export interface Contact {
  /** Lowest id first. */
  between: readonly [ContestantId, ContestantId];
  /** Who noticed the other. If nobody did, it was a near miss and not a meeting. */
  noticedBy: readonly ContestantId[];
  /** Where the one who arrived was standing. */
  position: Position;
  time: Ticks;
}

/** Two contestants who came close and have not been well apart since. */
export interface Meeting {
  /** Lowest id first. */
  between: readonly [ContestantId, ContestantId];
  /** Who knows that the other is there. */
  aware: readonly ContestantId[];
  /** False while there have only been walls between them. */
  hasLooked: boolean;
}

/** The player and NPCs are the same type. `GameState.playerId` says which one is the player. */
export interface Contestant {
  id: ContestantId;
  name: Name;
  age: number;
  sex: Sex;
  /**
   * The UI must not show these, or anything worked out from them. The player has to learn of a tie
   * by inspecting people, which is not possible yet.
   */
  ties: readonly Tie[];
  /** Null for the player, and for anyone whose turns are taken from outside. Not for the UI. */
  mind: Mind | null;
  /** When they are sent out of the base. Until then they cannot act or be met. */
  departsAt: Ticks;
  position: Position;
  /** Integer. Zero is dead. */
  health: number;
  maxHealth: number;
  stats: Stats;
  items: readonly Item[];
  /** The place they are in, or null out on the map. */
  location: Location | null;
  /** Ids of the hidden sites this contestant has found. See `visibleSites`. */
  discovered: readonly number[];
  /** Ticks spent awake that sleep has not yet made up for. */
  fatigue: Ticks;
  /** When hunger starts to cost health. */
  nourishedUntil: Ticks;
  /** Null when free to act now. */
  activity: Activity | null;
  collar: Collar;
  /** Null while alive. */
  death: Death | null;
}

/** Quadrants, as columns and rows from the north-west like `quadrantAt`. Changes at every dawn. */
export interface Zones {
  /** Deadly now, until the next dawn. */
  active: readonly Position[];
  /** Deadly from the next dawn, for one day. */
  announced: readonly Position[];
}

/** How the run ended for the player. */
export type Outcome =
  /** See `death` on the player for the cause. */
  | 'died'
  | 'sole-survivor'
  /** The last day ended with the player and someone else alive. Needs a disarmed collar. */
  | 'time-up';

/** Plain JSON data: no classes, functions, undefined or non-finite numbers. Never mutated. */
export interface GameState {
  seed: number;
  rng: Rng;
  time: Ticks;
  playerId: ContestantId;
  map: IslandMap;
  sites: readonly Site[];
  foraged: readonly ForagedSpot[];
  /** What has been opened and taken, for places where anything has. */
  traces: Readonly<Record<PlaceId, Trace>>;
  contestants: readonly Contestant[];
  zones: Zones;
  /** Every contact so far, oldest first. Not for the UI, which has the `contact` event. */
  contacts: readonly Contact[];
  /** Not for the UI: it tells who noticed the player. */
  meetings: readonly Meeting[];
  /** Keep going after the player dies, until one contestant is left or time runs out. */
  outlivesPlayer: boolean;
  /** Null while the run is going. Once set, nothing in the state changes any more. */
  outcome: Outcome | null;
}

/** A working copy of the state that is safe to change while a turn resolves. Sim internal. */
export interface DraftState extends GameState {
  sites: Site[];
  contestants: Contestant[];
  contacts: Contact[];
  traces: Record<PlaceId, Trace>;
}

export type RejectionReason =
  /** Not a well-formed action. */
  | 'invalid-action'
  | 'unknown-contestant'
  /** The run has ended. See `GameState.outcome`. */
  | 'run-over'
  | 'dead'
  /** Not sent out of the base yet. */
  | 'inside'
  /** Busy, or another contestant is due to act first. */
  | 'not-your-turn'
  /** The way is sea, mountain or off the map. */
  | 'blocked'
  /** The base cannot be entered. */
  | 'locked'
  /** Not possible inside a place. Leave it first. */
  | 'in-location'
  /** Only possible inside a place. */
  | 'not-in-location'
  /** There is no such thing in this room, or no such door. */
  | 'out-of-reach'
  | 'no-food';

/** Something that happened to one contestant. */
export type ContestantEvent = { contestantId: ContestantId } & (
  /** Sent out of the base. Not sent for whoever leaves at the very start of the run. */
  | { type: 'departed' }
  | { type: 'moved'; from: Position; to: Position }
  | { type: 'entered'; place: PlaceId; placeKind: PlaceKind }
  | { type: 'changed-room'; room: number }
  | { type: 'left' }
  | {
      type: 'inspected';
      thing: number;
      thingKind: ThingKind;
      /** Null if nothing turned up, even if something well hidden is still in there. */
      found: Item | null;
      /** It had been opened before, by anyone. */
      wasOpened: boolean;
      /** Ids of hidden sites close by that came to light. Only outdoors. */
      discovered: readonly number[];
      /** There is no wild food here because someone foraged nearby recently. */
      pickedClean: boolean;
    }
  /** TEMPORARY, with the `search` action. `found` is null if the search turned up nothing, even if something is still hidden there. */
  | {
      type: 'searched';
      found: Item | null;
      /** Ids of hidden sites that came to light, here or close by. */
      discovered: readonly number[];
      /** There was no wild food to find because someone foraged here recently. */
      pickedClean: boolean;
    }
  | { type: 'scanned'; discovered: readonly number[] }
  | { type: 'rested'; healed: number }
  | { type: 'ate'; food: Item }
  /** Fell asleep from exhaustion. `slept` or `woken` follows, as with any other sleep. */
  | { type: 'collapsed' }
  | { type: 'slept' }
  /** Sleep cut short because the dawn announcement named the quadrant they are in. */
  | { type: 'woken'; cause: 'zone-announced' }
  | { type: 'died'; cause: DeathCause }
  /** The player noticed someone close by. Nothing tells the player when only the other did. */
  | { type: 'contact'; otherId: ContestantId; position: Position }
);

/** Something that happened during a step, for the UI to describe. In the order it happened. */
export type GameEvent =
  | ContestantEvent
  /** Sent at the start of day 2 and later. Read day 1's announcement from `GameState.zones`. */
  | {
      type: 'dawn';
      /** The day that is starting. */
      day: number;
      active: readonly Position[];
      announced: readonly Position[];
      /** Everyone who died since the last dawn. Those killed by this dawn's zones come tomorrow. */
      dead: readonly ContestantId[];
      /** How many are left once `dead` is taken off, so it also counts this dawn's victims. */
      remaining: number;
    }
  | { type: 'ended'; outcome: Outcome };

export type StepResult =
  | { ok: true; state: GameState; events: GameEvent[] }
  /** `state` is the same object that was passed in. */
  | { ok: false; state: GameState; reason: RejectionReason };
