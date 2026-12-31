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

/** Personality. Each runs from 0 to 100, where 50 is ordinary. */
export type Trait = 'loyal' | 'generous' | 'bold' | 'calm' | 'trusting' | 'honest';
export type Traits = Readonly<Record<Trait, number>>;

/** What someone will not easily betray. */
export type Value = 'family' | 'fairness' | 'no-killing' | 'own-life';

export type GoalKind =
  /** Live, whatever it costs others. */
  | 'survive'
  /** Get back to someone who is waiting at home. */
  | 'home'
  /** Refuse to play: hide and hurt nobody. */
  | 'refuse'
  /** Find `target` and see them through this. */
  | 'protect'
  /** Not to spend the last days alone. */
  | 'company'
  /** Get off the island. */
  | 'escape'
  /** Find out who is behind this. */
  | 'truth'
  /** Settle a score with `target`. */
  | 'score';

export interface Goal {
  kind: GoalKind;
  target: ContestantId | null;
}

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
  /** Behind their value. */
  belief: string;
}
