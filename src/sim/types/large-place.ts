import type { PlainItemType } from '../items.ts';
import type { BuildingPlan } from './building.ts';
import type { EscapeItemType, ItemType, LargeKind, LargeLook, LargeRoomKind, LootState, Terrain, ThingKind, Voice } from './world.ts';

/** Rooms are of kinds that large places have. */
export interface LargePlan extends BuildingPlan {
  legend: Readonly<Record<string, LargeRoomKind>>;
}

/** Both included. */
interface Range {
  min: number;
  max: number;
}

/** Everything about a large place. The rules are the same for all of them. */
export interface LargePlace {
  look: LargeLook;
  /** Where it stands, if there is room. */
  terrain: readonly Terrain[] | 'any';
  /** It may stand anywhere on that terrain. The others stand where it is nearest to the middle of the island. */
  isOutlying?: true;
  /** A link that looks like a `back-door` is only there on some islands. */
  plan: LargePlan;
  backDoorPercent: number;
  /** What each piece of furniture in the plan is to someone who searches it, or null if there is nothing to look through. */
  furniture: Readonly<Record<string, ThingKind | null>>;
  /** Rooms that NPCs only pass through. */
  passages: readonly LargeRoomKind[];
  locks: {
    /** If there are any, the keys are somewhere in the place. */
    rooms: readonly LargeRoomKind[];
    /** Those of them that are open if someone took anything before the run. */
    openedByLooters: readonly LargeRoomKind[];
    /** Like locked rooms, these never have the keys or an `EscapeItemType`. */
    darkRooms: readonly LargeRoomKind[];
  };
  /** Those that are here in every run. */
  escapeItems?: readonly EscapeItemType[];
  /** NPCs never go in of their own accord. */
  heldBySoldiers?: true;
  loot: LargePlaceLoot;
  texts: LargePlaceTexts;
}

export interface LargePlaceLoot {
  /** What there can be, in the order in which it is drawn. */
  types: readonly PlainItemType[];
  /** How likely each state is, relative to the others. */
  states: readonly { type: LootState; weight: number }[];
  stock: Readonly<Record<LootState, Readonly<Partial<Record<ItemType, Range>>>>>;
  /** Of the things without loot, how many somebody went through before the run. */
  searchedPercent: Readonly<Record<LootState, number>>;
  /** How likely it is in one thing of each room, relative to the others. None in rooms left out. */
  weights: Readonly<Partial<Record<ItemType, RoomWeights>>>;
}

type RoomWeights = Readonly<Partial<Record<LargeRoomKind, number>>>;

/** What can be read in a large place, and what each run has of it. If any of them are a `code-part`, every run has one of those. */
export interface LargePlaceTexts {
  all: readonly LargePlaceText[];
  /** Every run has one that tells each of these, besides the part of the code. */
  alwaysTells: readonly UsefulText[];
  /** Every run has one from each of these that tells nothing useful. */
  alwaysFrom: readonly Voice[];
  total: Range;
  useful: Range;
  /** In how many rooms they are at least. */
  fewestRooms: number;
}

type UsefulText = 'collar' | 'other-place';

export type LargePlaceText = LargePlaceTextBase & TextContent;

interface LargePlaceTextBase {
  /** No other text of any place has the same. */
  id: string;
  voice: Voice;
  /** What it is, for a heading. */
  source: string;
  text: string;
  rooms: readonly LargeRoomKind[];
  /** The only things it can be in. Without this, anything in those rooms that can hold texts. */
  things?: readonly ThingKind[];
}

type TextContent =
  | { tells: 'collar' | 'nothing-useful' }
  /** The text has `<digit>` and `<position>` where those of the run go. */
  | { tells: 'code-part' }
  | { tells: 'other-place'; leadsTo: readonly [LargeKind, ...LargeKind[]] };
