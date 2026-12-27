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

/** Kinds of weapon are left to milestone 2. */
export interface Item {
  kind: 'food' | 'weapon';
}

export type SiteKind = 'lot' | 'cache' | 'food';

/** A tile that was given contents at generation. */
export interface Site {
  /** Index into `GameState.sites`. */
  id: number;
  kind: SiteKind;
  position: Position;
  /** What is still there to be found. */
  items: readonly Item[];
}

export type Action = { type: 'rest' };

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

/** The player and NPCs are the same type. `GameState.playerId` says which one is the player. */
export interface Contestant {
  id: ContestantId;
  position: Position;
  /** Integer. Zero is dead. */
  health: number;
  maxHealth: number;
  stats: Stats;
  /** Null when free to act now. */
  activity: Activity | null;
}

/** Plain JSON data: no classes, functions, undefined or non-finite numbers. Never mutated. */
export interface GameState {
  seed: number;
  rng: Rng;
  time: Ticks;
  playerId: ContestantId;
  map: IslandMap;
  sites: readonly Site[];
  contestants: readonly Contestant[];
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
  | 'dead'
  /** Busy, or another contestant is due to act first. */
  | 'not-your-turn';

export type GameEvent = { type: 'rested'; contestantId: ContestantId };

export type StepResult =
  | { ok: true; state: GameState; events: GameEvent[] }
  /** `state` is the same object that was passed in. */
  | { ok: false; state: GameState; reason: RejectionReason };
