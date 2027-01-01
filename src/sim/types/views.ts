import type { OpenDoorAction } from './actions.ts';
import type { BuildingPlan, GridSpot, GridStance, PlanLink } from './building.ts';
import type { Demand, DemeanourReading, Encounter, EncounterMood, EncounterStage, Impression } from './encounters.ts';
import type { DeathCause, Name, Sex } from './people.ts';
import type { ContestantId, GunType, Item, ItemType, LargeKind, LargeLook, LargeRoomKind, LootState, Position, RoomKind, ThingKind, Ticks, Voice } from './world.ts';

/** What the player knows of a large place while they are in it. The plan is the same object on every call. */
export interface WalkView {
  look: LargeLook;
  floorPlan: BuildingPlan;
  stance: GridStance;
  /** Id of the thing right in front of the player, for the `inspect` action. */
  facedThing: number | null;
  /** Whether a step forward leads out of the building. */
  isFacingExit: boolean;
  /** Links of the plan that are locked now. */
  lockedDoors: readonly PlanLink[];
  exits: readonly PlanLink[];
  /** Everything to search in the room they are in. */
  things: readonly { id: number; kind: ThingKind; at: GridSpot; isOpened: boolean; isSearched: boolean }[];
  /** What wrappers, dust and the like say about the loot left in the whole building. Always true, and seen from the entrance on. */
  signs: LootState;
}

/** What the player would search with `search-around`. */
export interface SearchAroundView {
  /** Ids of the things nobody has opened, in the order they are searched. */
  things: readonly number[];
  /** How long it takes if nothing turns up. */
  longest: Ticks;
}

/** The locked door right in front of the player, and what they can do about it. */
export interface LockedDoorView {
  room: number;
  roomKind: RoomKind;
  /** Bare hands are always among them. */
  ways: readonly DoorWayView[];
}

export interface DoorWayView {
  action: OpenDoorAction;
  /** Falls as the player gets tired, but for the keys. */
  chance: 'certain' | 'good' | 'fair' | 'poor' | 'slight';
  noise: 'silent' | 'quiet' | 'loud' | 'very-loud';
  minutes: number;
  mayBreak: boolean;
  /** Leaves the player more tired than the time it takes would. */
  isTiring: boolean;
}

/** Something the player has read, and where. */
export interface ReadingView {
  /** Stays the same in every run. */
  id: string;
  voice: Voice;
  /** What it is, such as "a nurse's notebook". */
  source: string;
  text: string;
  /** Where it was found. */
  placeKind: LargeKind;
  room: LargeRoomKind;
}

/** One digit of the code that opens the collars. */
export interface CodePart {
  /** Where it is kept. */
  place: LargeKind;
  /** From 1 to 4. */
  position: number;
  digit: number;
}

/** What the player has learned from what they read. */
export interface TrailView {
  /** In the order they were read. */
  parts: readonly CodePart[];
  /** Places whose part has not been read. */
  missing: readonly LargeKind[];
  /** Places that something they read points to. */
  leads: readonly LargeKind[];
}

/** What the player needs to open a collar with the code. */
export interface CollarView {
  hasTool: boolean;
  /** The player's own first, then those of their companions. */
  collars: readonly {
    wearer: ContestantId;
    isOpen: boolean;
    canTry: boolean;
    triesLeft: number;
  }[];
  /** The code as far as the player has read it, null for each digit they don't know. */
  digits: readonly (number | null)[];
}

/** A tile where people died, with what the stone says. Who killed them is left out, as the player must not learn it here. */
export interface Grave {
  position: Position;
  /** In the order they died. */
  dead: readonly {
    id: ContestantId;
    name: Name;
    time: Ticks;
    cause: DeathCause;
    /** For `killed`: with what. Null is bare hands, and also stands for every other cause. */
    weapon: ItemType | null;
  }[];
}

/** The conversation the player is in, ready to show. */
export interface ConversationView {
  otherId: ContestantId;
  isCompanion: boolean;
  /** What they say now. */
  says: string;
  /** How they are taking it, as far as the player can tell. It depends on Conversation. */
  hint: string;
  /** Two to four things to say. Pass the id to `step` as `{ type: 'say', line: id }`. */
  lines: readonly { id: string; text: string }[];
  /** How many lines the player has said. */
  exchanges: number;
  /**
   * The person that they are asking the player about. Only there while they do. `known` is everyone
   * the player has met who fits what they said, whether it is them or not.
   */
  asksAbout?: Appearance & { known: readonly { id: ContestantId; name: Name | null; isCompanion: boolean }[] };
}

/** Someone who travels with the player, as far as the player can tell. */
export interface CompanionView extends Appearance {
  id: ContestantId;
  /** Null until they give it. */
  name: Name | null;
  /** The rest is null while they are out of sight. */
  condition: EncounterView['condition'];
  weapon: EncounterView['weapon'];
  doing: Exclude<EncounterView['doing'], 'facing-you' | 'running-away'> | null;
  /** Null also if they are on the same tile. */
  direction: Compass | null;
  distance: number | null;
  /** Whether `talk-to` is possible. */
  canTalk: boolean;
  /** Whether `attack-companion` is possible. `doing` says whether they are asleep. */
  canAttack: boolean;
}

export type Compass =
  | 'north'
  | 'north-east'
  | 'east'
  | 'south-east'
  | 'south'
  | 'south-west'
  | 'west'
  | 'north-west';

/** What anyone looks like at first sight. The age is a guess, to the nearest ten years. */
export interface Appearance {
  sex: Sex;
  apparentAge: number;
  /** Everyone knows the killers when they see one. */
  isKiller?: true;
}

export interface KnownKiller extends Appearance {
  id: ContestantId;
  name: Name;
  /** The player heard it at dawn, saw it, or did it. */
  isKnownDead: boolean;
}

/** What the player can make out about the person in front of them. */
export interface EncounterView extends Appearance {
  stage: EncounterStage;
  otherId: ContestantId;
  /** Null for the dead and for killers, who have no such music. */
  mood: EncounterMood | null;
  /** Null until they give it. */
  name: Name | null;
  /** The player has had an encounter with them before. */
  hasMet: boolean;
  /** Null until the player has watched them or stands in front of them. */
  condition: 'unhurt' | 'hurt' | 'badly-hurt' | 'barely-standing' | null;
  /** Null as for `condition`. */
  weapon: ItemType | 'none' | null;
  doing: 'walking' | 'searching' | 'resting' | 'eating' | 'sleeping' | 'facing-you' | 'running-away' | 'dead';
  /** Why they have not noticed the player. Null once they have. */
  attention: 'turned-away' | 'busy' | 'asleep' | null;
  /** How they still are after the player startled them. */
  startled?: NonNullable<Encounter['startled']>;
  /** The room they are running into. Only there in the `chase` stage. */
  runsTo?: number;
  /** They have told the player to their face what they hold against them. */
  hasAccused: boolean;
  /** Only there face to face with someone who can be threatened. */
  impression?: Impression;
  /** Only there while they threaten the player. `reading` is null until the player has analysed them. */
  threat?: { demand: Demand; text: string; reading: DemeanourReading | null };
  /** What they said, if it was in this encounter and is still true. */
  accusation: string | null;
  /** The warning that they called out as they met. `id` as in `warningsView`. */
  calledOut?: { id: number; text: string };
  /** What the player was told that may be about this person, by the `id` of `warningsView`. */
  warnedOf: readonly {
    id: number;
    /** Certain. If not, they only fit the description, and it had more to it than sex and age. */
    isSure: boolean;
  }[];
  /** Who is with them, as far as the player can see. */
  companions: readonly Appearance[];
  /** Null if they are on the same tile, or in the same room. */
  direction: Compass | null;
  /** Steps away. */
  distance: number;
  /** Null unless they are fighting. Their weapon is in `weapon`. */
  fight: {
    /** From 1. */
    round: number;
    /** What the player has in hand. Null is bare hands. */
    inHand: ItemType | null;
    /** How often it can still be fired. Null for weapons that are not fired. */
    shots: number | null;
    /** They have asked the player to stop, with or without food in return. */
    offer: 'words' | 'food' | null;
    /** Who asked, and whether that would end it for everyone or only for them. Null without an offer. */
    offeredBy: { id: ContestantId; isForAll: boolean } | null;
    /** Everyone in it, the player included and also those who fell or ran, in the order of their turns. */
    people: readonly FighterView[];
    /** Whose turn it is. Always the player's when the UI gets to see it. */
    turn: ContestantId;
  } | null;
  /** What the dead person carried. Empty before then. */
  spoils: readonly Item[];
  /** Only there while the player is at a body. */
  body?: {
    /** They were on the player's side. */
    isCompanion: boolean;
    /** How many more bodies with anything on them come after this one. */
    left: number;
  };
}

/** Someone in a fight, as far as the player can tell. */
export interface FighterView extends Appearance {
  id: ContestantId;
  isYou: boolean;
  side: 'yours' | 'theirs';
  /** Null until they give it. */
  name: Name | null;
  /** Null for the dead. */
  condition: EncounterView['condition'];
  /** What they have in hand. */
  weapon: ItemType | 'none';
  /** `ready` before they have done anything, or if someone struck them while they stood aside. */
  doing: 'ready' | 'striking' | 'trying-to-run' | 'protecting' | 'asking-to-stop' | 'holding-back' | 'stopped' | 'fled' | 'dead';
  /** Whom they last struck at, or are protecting. */
  about: ContestantId | null;
}

export interface AmmunitionView {
  /** In everything they carry together. */
  rounds: number;
  /** One for each kind of gun that can be loaded now. */
  loadable: readonly LoadableGun[];
}

/** `shots` is what is in it now. */
export interface LoadableGun {
  gun: GunType;
  shots: number;
  capacity: number;
}
