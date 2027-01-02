import type { Reason, VisitKind } from './history.ts';
import type { Name } from './people.ts';
import type { Appearance, EncounterView } from './views.ts';
import type { ContestantId, ItemType, Position, Ticks } from './world.ts';

export type Deed =
  | { type: 'hid'; who: ContestantId; reasons: readonly Reason[] }
  | { type: 'holed-up' }
  | { type: 'headed-for-large-place' | 'left-large-place'; visit: VisitKind; site: number; reasons: readonly Reason[] };

export type WrongKind =
  | 'stole-food'
  /** Hurt them badly in a fight. */
  | 'hurt'
  /** Killed someone who travelled with them or whom they were fond of, or their partner or family. */
  | 'killed-companion'
  | 'killed-kin';

/** What someone did that calls for revenge. */
export interface Wrong {
  kind: WrongKind;
  /** Who was killed, if that is what it was. */
  victim: ContestantId | null;
  /** How much of their full health it cost them, in percent. Zero unless they were hurt. */
  harm: number;
  /** They were hurt in a fight that they had not started. */
  wasAttacked: boolean;
  time: Ticks;
  position: Position;
  /** Who told them who did it. Null if they know it for themselves. */
  toldBy: ContestantId | null;
}

/** One of only four, and never more exact than that. */
export type Bearing = 'north' | 'east' | 'south' | 'west';

/** Where someone they are after has really been seen. */
export interface Lead {
  position: Position;
  time: Ticks;
  /** Who told them. Null if they saw it themselves. */
  from: ContestantId | null;
  /** They have been there since. */
  isChecked: boolean;
}

/** Where someone who looks for people has been, and what they have to go by. */
export interface Search {
  /** Which way to go, while the person is far off. Null close by, where they have to ask and search. */
  heading: Bearing | null;
  /** Which way they last knew the other to be, for as long as they have nothing better to go by. */
  cameBy: Bearing | null;
  /** The latest one. */
  lead: Lead | null;
  /** Quadrants they have gone through and spots they have looked at, oldest first. They forget in time. */
  areas: readonly Position[];
  spots: readonly Position[];
}

/** How far someone has got with their revenge on the target of their goal. */
export interface Revenge extends Search {
  wrong: Wrong;
  since: Ticks;
  /** First getting fit again, then looking for a weapon, then for the person. */
  stage: 'recovering' | 'arming' | 'hunting';
  /** When they stop looking for a weapon. */
  armUntil: Ticks | null;
  setOutAt: Ticks | null;
  /** The last time they had a new lead or knew which way to go. */
  newsAt: Ticks;
  /** When they last noticed the person. */
  foundAt: Ticks | null;
  /** They are having it out with the player at this moment. */
  isConfronting: boolean;
}

/** Someone out for revenge has asked after the person they are looking for. */
export interface Inquiry {
  by: ContestantId;
  about: ContestantId;
  asked: ContestantId;
  time: Ticks;
  answer: 'lead' | 'dead' | 'nothing' | 'refused';
  /** Where that was. */
  position: Position;
  /** They said where they had seen the person, even if it was no news. */
  hasTold: boolean;
  /** How the one who asked looked at that moment. */
  looks: Appearance & { condition: NonNullable<EncounterView['condition']>; weapon: ItemType | null };
  /** Who was with the one they asked, and heard it all. */
  heardBy: readonly ContestantId[];
}

/** Someone was told that a person was asking about the player, by one who was there. It goes no further, but for the player. */
export interface Rumour {
  /** Index into `GameState.inquiries`. */
  inquiry: number;
  to: ContestantId;
  from: ContestantId;
  time: Ticks;
}

/** Someone told the player that a person was asking about them. It holds what was said and nothing else, but for `who`. */
export interface Warning {
  /** Index into `GameState.inquiries`. */
  inquiry: number;
  /** Who was asking. The player must not be told, unless they find out: see `WarningView.person`. */
  who: ContestantId;
  from: ContestantId;
  /** Only there if they were not asked themselves, but heard of it from someone who was. */
  isHearsay?: true;
  toldAt: Ticks;
  told: WarningLooks & { position: Position; time: Ticks };
  /** What they said that they, or whoever was with them, had answered. Null if they have not said. */
  admitted: Admission | null;
}

export interface WarningLooks extends Appearance {
  /** Given name. Null if they did not know it. */
  name: string | null;
  /** Null if there was nothing to say about it. */
  condition: Exclude<NonNullable<EncounterView['condition']>, 'unhurt'> | null;
  weapon: ItemType | null;
}

export type Admission =
  /** They said where they had seen the player. */
  | 'told'
  | 'kept-quiet'
  /** They had not seen the player. */
  | 'knew-nothing'
  /** It was not they who were asked, but someone with them, who said where the player had been, or did not. */
  | 'other-told'
  | 'other-did-not';

/** What the player was told about someone who was asking about them. */
export interface WarningView extends WarningLooks {
  /** Stays the same. */
  id: number;
  /** Where and when that person was asking. */
  position: Position;
  time: Ticks;
  /** Who said so. */
  from: Appearance & { id: ContestantId; name: string | null };
  /** They had it from someone else, and said so. */
  isHearsay?: true;
  toldAt: Ticks;
  admitted: Admission | null;
  /** Whom it was about, once the player can be certain: they gave that name, or fit and have said what they want. */
  person: ContestantId | null;
  /** The player has made peace with that person, or killed them, or knows that they are dead. */
  isOver: boolean;
  /** Only there if it is over. */
  ending?: HunterEnding;
}

/** Someone told the player to their face what they hold against them. */
export interface Accusation {
  by: ContestantId;
  wrong: WrongKind;
  time: Ticks;
  /** Word for word. It stays as they said it, whatever changes them while the two face each other. */
  text?: string;
  /** The details that they gave. */
  said?: AccusationDetails;
  /** What the player saw of them, up to the end of the last encounter with them. */
  seen?: Pick<WarningLooks, 'condition' | 'weapon'> & { position: Position; time: Ticks };
}

export interface AccusationDetails {
  /** Given name of whom the player killed, if they said it. */
  victim: string | null;
  /** Where and when it was done, if they said so. */
  place: { position: Position; time: Ticks } | null;
  /** They were told that it was the player. */
  wasTold: boolean;
}

/** How it ended with someone who was after the player: peace, giving up in a talk with the player, killed by the player, or dead some other way that the player knows of. */
export type HunterEnding = 'peace' | 'gave-up' | 'killed' | 'dead';

/** Someone who has told the player to their face what they hold against them, as far as the player saw and heard. */
export interface AccuserView extends Appearance {
  person: ContestantId;
  /** Null until they give it. */
  name: Name | null;
  /** How they were when last seen, and where and when that was. */
  condition: WarningLooks['condition'];
  weapon: ItemType | null;
  position: Position;
  time: Ticks;
  /** What they said was done, and when they first and last said so. `victim` is a given name. */
  wrong: WrongKind;
  said: AccusationDetails;
  accusedAt: Ticks;
  lastAccusedAt: Ticks;
  /** Ids of the warnings that were certainly about them. */
  warningIds: readonly number[];
  /** Whether the player knows that they are no longer after them. If they gave up without saying so, the player cannot tell. */
  isOver: boolean;
  ending: HunterEnding | null;
}

/** One person killed another, and who knows that. */
export interface Killing {
  victim: ContestantId;
  by: ContestantId;
  time: Ticks;
  position: Position;
  /** Who travelled with the victim at that moment, without the killer. */
  companions: readonly ContestantId[];
  /** The killer, those who saw it, and those who were told since. */
  knownTo: readonly ContestantId[];
  /** Everyone for whom the body is nothing new: they were there, have lost a companion, or found it since. */
  seenBy: readonly ContestantId[];
}
