import type { ContestantId, ItemType, Ticks } from './world.ts';

export interface Stats {
  conversation: number;
  fighting: number;
  survival: number;
}

/** A disarmed collar is not affected by kill zones or by the detonation at the end. */
export type Collar = 'live' | 'disarmed';

export type DeathCause = 'kill-zone' | 'detonation' | 'hunger' | 'killed' | 'tampering' | 'soldiers';

export interface Death {
  cause: DeathCause;
  time: Ticks;
  /** For `killed`: by whom, and with what. Null is bare hands. */
  by?: ContestantId;
  weapon?: ItemType | null;
  /** Only there if they were killed in their sleep, by a companion. */
  inSleep?: true;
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

/** How an NPC tends to act, from their personality. See `CONFIG.npc.temperaments`. */
export type Temperament = 'cautious' | 'bold' | 'restless';

/** What someone will not easily betray. */
export type Value = 'family' | 'fairness' | 'own-life';

export type GoalKind =
  /** Live, whatever it costs others. */
  | 'survive'
  /** Get off the island. */
  | 'leave'
  /** Find `target`, and then stay with them and protect them. */
  | 'find'
  /** Settle a score with `target`. */
  | 'kill'
  /** Get back something that was taken from them. Nobody has this yet. */
  | 'recover'
  /** Not to spend the last days alone. */
  | 'company'
  /** See to it that nobody else dies. */
  | 'stop-killing';

/** What is behind a goal. */
export type GoalReason =
  /** Someone is waiting for them. */
  | 'home'
  /** They want to know who is behind this. */
  | 'answers'
  /** Nothing but the goal. */
  | 'itself';

export interface Goal {
  kind: GoalKind;
  target: ContestantId | null;
  /** How much it drives them, from 0 to 100. Theirs for good, whatever their goal becomes. */
  strength: number;
  why: GoalReason;
}

export type Aim = Omit<Goal, 'strength'>;

/** How someone feels about another. The other may feel quite differently. */
export interface Feeling {
  /** From -100 to 100. */
  affection: number;
  /** From -100 to 100. */
  trust: number;
  /** From 0 to 100. */
  fear: number;
}

/**
 * What someone was before all this, for the story. Every text except `job` is written to follow
 * their name, such as "lives above a bakery".
 */
export interface Past {
  job: string;
  home: string;
  /** Behind the goal they came with, which can change later. */
  reason: string;
  /** Behind their value, or else behind a modifier or a refusal to kill. */
  belief: string;
}
