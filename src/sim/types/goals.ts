import type { Waiting } from './mind.ts';
import type { Appearance } from './views.ts';
import type { ContestantId, Position, Ticks } from './world.ts';

/**
 * Something the player took on for someone in a conversation. For now only finding a person. Another
 * kind would share the first few properties and the ending. For the UI there is `goalsView`, as this
 * says more than the player knows.
 */
export interface PlayerGoal {
  /** Index into `GameState.goals`. */
  id: number;
  kind: 'find';
  /** Who asked. */
  asker: ContestantId;
  takenAt: Ticks;
  /** Where that was. */
  position: Position;
  /** Null while it is open. */
  ending: GoalEnding | null;

  /** Whom to find. */
  target: ContestantId;
  /** What the player was told about them, besides their name and how the two know each other. */
  told: Appearance & { lastSeen: { position: Position; time: Ticks } | null };
  /** Where the one who asked said they would wait. */
  waits: Waiting | null;
  /** What the player has found out, oldest first. */
  clues: readonly GoalClue[];
  /** People who fit, but turned out to be someone else. */
  ruledOut: readonly ContestantId[];
  /** Up to where contacts and `GameState.heard` have been gone through. */
  followed: { time: Ticks; heard: number };
  /** The two have met again, and it is not settled yet who goes with whom. */
  isReunion: boolean;
}

/** `isTold` is whether the player has passed it on to the one who asked. */
export type GoalClue = { isTold: boolean; position: Position; time: Ticks } & (
  /** Noticed someone who fits what they were told. It can be anyone. */
  | { type: 'fits'; who: ContestantId }
  /** Heard from someone else of a person who fits. */
  | { type: 'heard' }
  /** Killed someone who fits, without knowing who it was. */
  | { type: 'killed-someone'; who: ContestantId }
  /** Was with the person sought, and knows it was them. */
  | { type: 'met' }
  /** Told them who is looking for them. */
  | { type: 'answer'; answer: 'glad' | 'unwilling' }
  /** They are dead: read out at dawn, seen to die, killed by the player, or so the one who asked said. */
  | { type: 'dead'; how: 'announced' | 'seen' | 'killed' | 'told' }
);

/** The most important thing the player can tell the one who asked, and has not yet. */
export type GoalNews =
  | 'nothing'
  | 'seen'
  | 'heard'
  | 'killed-someone'
  | 'met'
  | 'glad'
  | 'unwilling'
  | 'with-you'
  | 'dead'
  | 'killed';

export interface GoalEnding {
  status: Exclude<GoalStatus, 'open'>;
  how: GoalEndingKind;
  time: Ticks;
  /** How the one who asked took it, once they know. */
  reaction: 'well' | 'badly' | null;
}

export type GoalStatus = 'open' | 'fulfilled' | 'failed' | 'dropped';

export type GoalEndingKind =
  /** Fulfilled: the two have met again, with the player there. */
  | 'reunited'
  /** Fulfilled: the player told the one who asked where the other is, or that they will not be found. */
  | 'told-alive'
  | 'told-unwilling'
  /** Fulfilled: the player brought the news of the death. */
  | 'told-dead'
  /** Failed: they had to say that they killed them. */
  | 'confessed'
  /** Failed: they were dead before they were found, and the one who asked knew. */
  | 'died-first'
  /** Failed: the one who asked is dead. */
  | 'asker-died'
  /** Fulfilled, though not by the player, who only heard of it. */
  | 'found-alone'
  /** Dropped by the player. */
  | 'dropped';

/** A goal of the player, in words and in parts, with only what the player knows. */
export interface GoalView {
  /** Stays the same. For `drop-goal`, and in `goal` events. */
  id: number;
  kind: 'find';
  status: GoalStatus;
  /** Such as "Find Omar". */
  title: string;
  /** Who asked. They gave their name. */
  asker: Appearance & { id: ContestantId; name: string; isWithYou: boolean };
  /** Whom to find. `id` and `isWithYou` tell nothing until the player knows who it is. */
  sought: Appearance & { id: ContestantId | null; name: string; relation: string; isWithYou: boolean };
  takenAt: Ticks;
  /** What the player was told, in one to three sentences. */
  told: readonly string[];
  /** What they have found out since, oldest first. */
  known: readonly { time: Ticks; text: string }[];
  /** Null while it is open. */
  ending: { how: GoalEndingKind; time: Ticks; text: string } | null;
}
