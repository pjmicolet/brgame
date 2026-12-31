import type { Direction, EncounterAction } from './actions.ts';
import type { Fight } from './fights.ts';
import type { Talk } from './talk.ts';
import type { ContestantId, Position, Ticks } from './world.ts';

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
  /** False while there have only been walls between them, or they are about to see each other. */
  hasLooked: boolean;
  /** When someone in the same room as the player in a large place looks up, unless one of them is gone by then. */
  looksAt?: Ticks;
  /** The player has sneaked past them in a large place, and can be met again once out of the room. */
  isPassed?: true;
}

/**
 * Someone the player has to deal with before doing anything else. The clock stands still, except
 * while they watch. For the UI there is `encounterView`, as this says more than the player knows.
 */
export interface Encounter {
  other: ContestantId;
  stage: EncounterStage;
  /** The player has taken the time to watch them. */
  isWatched: boolean;
  /** They walked up to the player, so they will not refuse to talk. */
  cameToTalk: boolean;
  /** Questions that have been asked. */
  asked: readonly Question[];
  /** What they called out as they met, if that was a warning: index into `GameState.warnings`. */
  called?: number;
  /** The way the player was walking when they saw them, outdoors. */
  heading?: Direction;
  /** The player spoke to them while they were unaware, and they have not got over it. */
  startled?: Extract<Startled, 'backs-off' | 'raises-weapon'>;
  /** What the player demanded, once they have called the bluff. */
  demand?: Demand;
  /** The player has fired a round, so they know that the gun is loaded. */
  hasFired?: true;
  /** Only there in the `threatened` stage. */
  threat?: Threat;
  /** Null unless they are fighting. */
  fight: Fight | null;
  /** Only there while they talk. For the UI there is `conversationView`. */
  talk?: Talk;
  /** Only there after a fight won with companions: the dead still to come, whose things are up for grabs. */
  spoils?: Spoils;
}

/** What someone demands from the player, or else. */
export interface Threat {
  demand: Demand;
  /** What they said last. */
  text: string;
  /** How often the player has analysed them instead of answering. */
  looks: number;
  /** They have fired a warning shot. */
  hasProved: boolean;
}

export interface Spoils {
  /** Everyone who died there, and which of them comes next after the present one. */
  dead: readonly ContestantId[];
  next: number;
  /** The player has taken something. */
  hasTaken: boolean;
  /** Those of the dead who were on the player's side. */
  companions: readonly ContestantId[];
  /** Companions who fought and are still there. */
  helpers: readonly ContestantId[];
}

export type EncounterStage =
  /** The player has seen them, and does not seem to have been seen. */
  | 'spotted'
  /** Both know of each other. */
  | 'face-off'
  | 'talk'
  /** They have said that the player's gun is not loaded, and wait for an answer. */
  | 'bluff'
  /** They threaten the player, and wait for an answer. See `EncounterView.threat`. */
  | 'threatened'
  | 'fight'
  /** They are running from the player, who can go after them. See `EncounterView.runsTo`. */
  | 'chase'
  /** They are dead, and the player can take what they carried. */
  | 'spoils';

/** How someone who was unaware takes it when they are spoken to. */
export type Startled = 'calms-down' | 'backs-off' | 'runs' | 'raises-weapon';

export type Demand = 'food' | 'weapon';

/** How someone looks at the player who might threaten them, by what can be seen. */
export type Impression = 'unimpressed' | 'uneasy' | 'frightened';

/** How the person in front of the player feels towards them, for the music. What they do counts before what they feel. */
export type EncounterMood = 'normal' | 'suspicious' | 'aggressive' | 'scared';

/** What someone does about a threat. The last three are about a gun that they thought was empty. */
export type ThreatAnswer =
  | 'gave-food'
  | 'gave-weapon'
  | 'refused'
  /** They have no food. */
  | 'has-none'
  | 'ran'
  | 'attacked'
  | 'called-bluff'
  | 'saw-back-down'
  | 'attacks-empty'
  | 'leaves-empty';

/** When someone who threatens the player says something, and what they do with it. More events may follow. */
export type ThreatMoment =
  | 'demands-food'
  | 'demands-weapon'
  /** The player has analysed them. */
  | 'waits'
  /** They fire a warning shot, so the gun was loaded. */
  | 'proves'
  | 'attacks'
  /** They leave without anything. */
  | 'gives-up'
  | 'finds-nothing'
  /** They have what they wanted and leave, or strike once before that. */
  | 'takes-it'
  | 'takes-and-hurts';

/** How scared someone is. */
export type Dread = 'calm' | 'uneasy' | 'scared';

/** How someone who threatens the player behaves. `cold` people may hurt the player even after getting what they want. */
export type Demeanour = 'cold' | 'desperate' | 'nervous' | 'steady';

/** What a close look at someone tells. All of it is true. */
export interface DemeanourReading {
  condition: 'unhurt' | 'hurt' | 'badly-hurt' | 'barely-standing';
  dread: Dread;
  demeanour: Demeanour;
}

export type Question = Extract<EncounterAction['type'], `ask-${string}`>;

/** Someone the player has had an encounter with before. */
export interface Acquaintance {
  id: ContestantId;
  /** They have told the player their name. */
  isNamed: boolean;
}
