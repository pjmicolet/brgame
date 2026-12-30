import type { ContestantId, ItemType, Position, Ticks } from './world.ts';

/** A fight. The two it started with take turns, attacker first in every pair, and so do any companions who were near. */
export interface Fight {
  between: readonly [ContestantId, ContestantId];
  /** The attacker strikes the first blow, because the other did not see it coming. */
  isSurprise: boolean;
  /** That free first blow is no critical one: the other was run down, and knew who was after them. */
  isRunDown?: true;
  /** Turns taken so far, by either. */
  turns: number;
  inHand: readonly [ItemType | null, ItemType | null];
  /** Who has asked the other to stop already. NPCs only ask once. */
  hasPleaded: readonly [boolean, boolean];
  /** Who has cost whom how much health so far. Only there if anyone has. */
  harm?: readonly { by: ContestantId; to: ContestantId; health: number }[];
  /** Who has tried to run and failed, once for each try. Only there if anyone has. */
  failedRuns?: readonly ContestantId[];
  /** What the player has been offered to stop, until they do something else. */
  offer: 'words' | 'food' | null;
  /**
   * Only there if companions were near when it began. Everyone's weapon and whether they have asked
   * are then in here, and the pairs above only say how it started.
   */
  melee?: Melee;
}

/** What makes a fight one of several people. */
export interface Melee {
  /** In the order of their turns, with the one who was attacked first. Nobody is ever taken off. */
  people: readonly Fighter[];
  /** From 1. It goes up when everyone has had their turn. */
  round: number;
  /** Turns since anyone last struck. If nobody does for a whole round, it is over. */
  quiet: number;
  /** Whether each side has struck yet, attackers first. */
  hasStruck: readonly [boolean, boolean];
  /** Who made the offer, and whether they speak for everyone on their side. */
  offeredBy: { id: ContestantId; isForAll: boolean } | null;
}

/** What someone in a fight of several people means to do. */
export type Stance =
  | 'strikes'
  /** Takes the blows meant for a companion. */
  | 'protects'
  /** Asked the others to stop. */
  | 'pleads'
  /** Tried to get away, and has not managed yet. */
  | 'runs'
  | 'holds-back'
  /** Agreed to stop, while others went on. */
  | 'stopped';

export interface Fighter {
  id: ContestantId;
  /** 0 for those with the attacker. */
  side: 0 | 1;
  inHand: ItemType | null;
  hasPleaded: boolean;
  /** Null until they have had a turn, or if they have to make up their mind again. */
  stance: Stance | null;
  /** Whom they last struck at or protect. */
  about: ContestantId | null;
  hasHadTurn: boolean;
  /** Has struck, protected or spoken up for their side. */
  hasHelped: boolean;
  /** Does not agree with the attack that their side made. */
  isAgainst: boolean;
  /** Dead, or got away, after so many turns. */
  out: { how: 'died' | 'fled'; at: number } | null;
}

export type FightEnd =
  /** `by` killed the other, or the last of the others. */
  | 'death'
  /** `by` got away, and nobody was left on their side. */
  | 'flight'
  /** `by` asked, and the other agreed. */
  | 'truce'
  /** Neither could go on. */
  | 'broke-off';

/** A fight that is over, between NPCs or with the player. */
export interface FightRecord {
  between: readonly [ContestantId, ContestantId];
  position: Position;
  time: Ticks;
  isSurprise: boolean;
  turns: number;
  end: FightEnd;
  by: ContestantId;
  /** Only there if companions took part: everyone who was there, attackers first, and who died or ran. */
  sides?: readonly [readonly ContestantId[], readonly ContestantId[]];
  dead?: readonly ContestantId[];
  fled?: readonly ContestantId[];
}
