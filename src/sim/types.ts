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

export type ItemKind = 'food' | 'weapon';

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
  | 'pot-lid';

/** All food is worth the same. What each weapon does is left to milestone 2. */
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
  /** What is still there to be found. */
  items: readonly Item[];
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
  /** Look for items on the current tile, for hidden sites close by, and for wild food. */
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

/** The player and NPCs are the same type. `GameState.playerId` says which one is the player. */
export interface Contestant {
  id: ContestantId;
  /** When they are sent out of the base. Until then they cannot act or be met. */
  departsAt: Ticks;
  position: Position;
  /** Integer. Zero is dead. */
  health: number;
  maxHealth: number;
  stats: Stats;
  items: readonly Item[];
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
  contestants: readonly Contestant[];
  zones: Zones;
  /** Null while the run is going. Once set, nothing in the state changes any more. */
  outcome: Outcome | null;
}

/** A working copy of the state that is safe to change while a turn resolves. Sim internal. */
export interface DraftState extends GameState {
  sites: Site[];
  contestants: Contestant[];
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
  /** The base cannot be searched. */
  | 'locked'
  | 'no-food'
  /** No longer returned: exhausted contestants collapse instead. Kept until the UI drops it. */
  | 'exhausted';

/** Something that happened to one contestant. */
export type ContestantEvent = { contestantId: ContestantId } & (
  /** Sent out of the base. Not sent for whoever leaves at the very start of the run. */
  | { type: 'departed' }
  | { type: 'moved'; from: Position; to: Position }
  /** `found` is null if the search turned up nothing, even if something is still hidden there. */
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
    }
  | { type: 'ended'; outcome: Outcome };

export type StepResult =
  | { ok: true; state: GameState; events: GameEvent[] }
  /** `state` is the same object that was passed in. */
  | { ok: false; state: GameState; reason: RejectionReason };
