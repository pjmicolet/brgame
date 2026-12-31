import type { Reason } from './history.ts';
import type { Feeling } from './people.ts';
import type { Revenge, WarningLooks, Wrong } from './revenge.ts';
import type { Appearance, EncounterView } from './views.ts';
import type { ContestantId, Position, SiteKind, Ticks } from './world.ts';

/** How a conversation went, for the person the player talked to. */
export type TalkOutcome =
  /** They join the player. */
  | 'joins'
  /** They may, if asked again later. */
  | 'not-yet'
  | 'refuses'
  /** They had enough, and left. */
  | 'leaves'
  | 'attacks'
  /** Someone who was after the player lets go of it. */
  | 'peace'
  /** The same, but without peace: they walk away from it for good. */
  | 'gives-up'
  /** A peaceful end, without an answer to anything. */
  | 'parted'
  /** With a companion: they go on together, or not. */
  | 'stays'
  | 'parts';

/** A conversation that is going on. It refers to the texts in `dialogue/` by id, and never holds any. */
export interface Talk {
  /** `hunter` is for those who are after the player for something they did, and `hunter-again` for a second talk about it. */
  tree: 'stranger' | 'companion' | 'hunter' | 'hunter-again';
  node: string;
  /** Ids of the lines said so far. */
  said: readonly string[];
  /** What these did to their feelings, all together. */
  moved: Feeling;
  /** What they told when asked what they have seen. */
  news: Testimony | 'refused' | null;
  /** What stood in the way of them joining, apart from their own wishes. */
  obstacle: 'no-room' | 'their-companion' | 'your-companion' | null;
  /**
   * The player asked them to join although they had only just said no. Only there if so. `warned`:
   * they told the player to stop. `again`: that was not the first time. `gave-in`: they said yes.
   */
  insisted?: 'warned' | 'again' | 'gave-in';
  /** Which of the player's goals it is about. Only there once one has come up. */
  goal?: number;
}

/** A conversation that is over. */
export interface TalkRecord extends Pick<Talk, 'said' | 'moved'> {
  with: ContestantId;
  time: Ticks;
  outcome: TalkOutcome;
  /** Which revenge it was about. Only there if it was about one. */
  about?: Pick<Revenge, 'since'> & Pick<Wrong, 'kind'>;
  /** It ran to its end, with a last reply, and nobody walked away before that. */
  hadClosing?: true;
  /** As in `Talk`. */
  insisted?: Talk['insisted'];
  /** How they were when they said no, to tell later whether anything has changed. Only there if they did. */
  then?: {
    condition: NonNullable<EncounterView['condition']>;
    isHungry: boolean;
    /** How many people there were on both sides, if it was one of the others who stood in the way. */
    crowd: number | null;
  };
}

/** Something the player noticed about a companion, until it is told. */
export interface CompanionNews {
  who: ContestantId;
  what: Exclude<CompanionHappening, 'warned'>;
  /** The main reason, if they gave one. */
  reason: Reason | null;
}

export type CompanionHappening =
  /** Said what they think of how things are going. */
  | 'argued'
  /** Left openly. */
  | 'parted'
  /** Was not there any more when the player woke up or came back. */
  | 'gone'
  /** The same, with the player's food. */
  | 'stole-food'
  /** The two have lost each other. */
  | 'lost'
  | 'died'
  /** Is fighting someone else, close by. */
  | 'fought'
  /** Asked the player for food. */
  | 'hungry'
  /** Partner or family of a companion, who comes along from now on. */
  | 'brought'
  /** Suspects the player, after someone was killed or went missing. */
  | 'wary'
  /** Means to kill someone in the group while they sleep, and says or does something that gives it away. */
  | 'spoke-darkly'
  | 'sized-up'
  /** The same, but another companion has noticed and tells the player. */
  | 'watched'
  /** Has just killed a companion in their sleep, and the player sees who it was. */
  | 'killed-sleeper'
  /** Told the player that someone was asking about them. */
  | 'warned';

/** What someone tells the player they have seen. Always true as far as they know. */
export type Testimony =
  /** Someone who attacked them or whoever was with them, and may have killed. */
  | ({ kind: 'attacker'; hasKilled: boolean; time: Ticks } & Appearance)
  /** Someone they noticed, and where and when. */
  | ({ kind: 'person'; position: Position; time: Ticks } & Appearance)
  /** Someone was asking about the player. `warning` is the `id` of `warningsView`. */
  | ({ kind: 'hunter'; warning: number; position: Position; time: Ticks } & WarningLooks)
  /** A building that they have been through. */
  | { kind: 'searched-building'; site: number; position: Position }
  /** A hidden place that they have not searched. It is on the player's map from now on. */
  | { kind: 'hidden-place'; site: number; siteKind: SiteKind; position: Position }
  | { kind: 'nothing' };
