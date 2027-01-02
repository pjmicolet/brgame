import type { Rng } from '../rng.ts';
import type { Activity, Direction } from './actions.ts';
import type { Acquaintance, Contact, Encounter, Meeting } from './encounters.ts';
import type { FightRecord } from './fights.ts';
import type { PlayerGoal } from './goals.ts';
import type { HarbourState } from './harbour.ts';
import type { HistoryEntry } from './history.ts';
import type { Flight, Group, Mind } from './mind.ts';
import type { Collar, Death, Name, Sex, Stats, Tie } from './people.ts';
import type { Accusation, Inquiry, Killing, Rumour, Warning } from './revenge.ts';
import type { CompanionNews, TalkRecord } from './talk.ts';
import type {
  ContestantId,
  ForagedSpot,
  IslandMap,
  Item,
  Location,
  PlaceId,
  Position,
  Reading,
  Site,
  Ticks,
  Trace,
} from './world.ts';

/** The player and NPCs are the same type. `GameState.playerId` says which one is the player. */
export interface Contestant {
  id: ContestantId;
  name: Name;
  age: number;
  sex: Sex;
  /** Seeks people out to kill them. Everyone knows from the start. */
  isKiller?: true;
  /**
   * The UI must not show these, or anything worked out from them. The player has to learn of a tie
   * by inspecting people, which is not possible yet.
   */
  ties: readonly Tie[];
  /**
   * Null for the player, and for anyone whose turns are taken from outside. Holds personality, goal,
   * feelings and memories. Like ties, the UI must not show any of it or let it be worked out.
   */
  mind: Mind | null;
  /** When they are sent out of the base. Until then they cannot act or be met. */
  departsAt: Ticks;
  position: Position;
  /** Integer. Zero is dead. */
  health: number;
  maxHealth: number;
  stats: Stats;
  items: readonly Item[];
  /** The place they are in, or null out on the map. */
  location: Location | null;
  /** Ids of the sites this contestant has found or been told of, of those not known from the start. See `visibleSites`. */
  discovered: readonly number[];
  /** Ids of the sites at which they have seen the soldiers who hold them. Only there once there are any. */
  soldiersSeenAt?: readonly number[];
  /** Ticks spent awake that sleep has not yet made up for. */
  fatigue: Ticks;
  /** When hunger starts to cost health. */
  nourishedUntil: Ticks;
  /** Null when free to act now. */
  activity: Activity | null;
  collar: Collar;
  /** Codes that did not open this collar. Only there once there are any. */
  wrongTries?: number;
  /** From then on the organisers take them for dead. Only there once it is open. */
  collarOpenedAt?: Ticks;
  /** Null while alive. */
  death: Death | null;
}

/** Quadrants, as columns and rows from the north-west like `quadrantAt`. Changes at every dawn. */
export interface Zones {
  /** Deadly now, until the next dawn. */
  active: readonly Position[];
  /** Deadly from the next dawn, for one day. */
  announced: readonly Position[];
}

/** How the run ended for the player. */
export type Outcome =
  /** See `death` on the player for the cause. */
  | 'died'
  | 'sole-survivor'
  /** By boat. See `aboard` for who came along. */
  | 'escaped'
  /** The last day ended with the player and someone else alive. Needs a disarmed collar. */
  | 'time-up';

/** Plain JSON data: no classes, functions, undefined or non-finite numbers. Never mutated. */
export interface GameState {
  seed: number;
  rng: Rng;
  time: Ticks;
  playerId: ContestantId;
  map: IslandMap;
  sites: readonly Site[];
  foraged: readonly ForagedSpot[];
  /** What has been opened and taken, for places where anything has. */
  traces: Readonly<Record<PlaceId, Trace>>;
  /** Rooms of large places that were locked and have been opened. Only there once there are any. */
  openedDoors?: readonly { site: number; room: number }[];
  /** What differs from the rounds of the soldiers. Only there once there is any. For the UI there is `harbourView`. */
  harbour?: HarbourState;
  /** Who left with the player in the boat. Only there once it has left, also if the player then died at sea. */
  aboard?: readonly ContestantId[];
  /** What the player has read, in that order. Only there once there is any. For the UI there is `readingsView`. */
  readings?: readonly Reading[];
  contestants: readonly Contestant[];
  zones: Zones;
  /** Only there in a small scene that names no zones. */
  hasNoNewZones?: true;
  /** How many more count as alive when people judge how far the run is. Nobody meets or hears of them. Only there in a small scene. */
  aliveElsewhere?: number;
  /** Every contact so far, oldest first. Not for the UI, which has the `contact` event. */
  contacts: readonly Contact[];
  /** Every fight that is over, oldest first. Not for the UI before the run is over. */
  fights: readonly FightRecord[];
  /** Not for the UI: it tells who noticed the player. */
  meetings: readonly Meeting[];
  /** Those on the run inside a large place. Only there if there are any. Not for the UI: it tells who is after the player. */
  flights?: readonly Flight[];
  /** The player's last step outdoors, and when it was done. */
  heading?: { direction: Direction; time: Ticks };
  /** Null while the player is free to go about their business. For the UI there is `encounterView`. */
  encounter: Encounter | null;
  /** Others the player has noticed and still has to deal with, in order. */
  sightings: readonly ContestantId[];
  acquaintances: readonly Acquaintance[];
  /** Conversations of the player that are over, oldest first. */
  talks: readonly TalkRecord[];
  /** Where and when others have told the player they saw someone. Not for the UI: it tells who. */
  heard: readonly { who: ContestantId; from: ContestantId; position: Position; time: Ticks }[];
  /** What the player has taken on for others, open or not, oldest first. For the UI there is `goalsView`. */
  goals: readonly PlayerGoal[];
  /** Who was asked after whom, oldest first. Not for the UI: it tells who is after whom. */
  inquiries: readonly Inquiry[];
  /** What the player was told about people who asked after them, oldest first. For the UI there is `warningsView`. */
  warnings: readonly Warning[];
  /** Who has told the player to their face what they did, oldest first. Not for the UI. */
  accusations: readonly Accusation[];
  /** Who has heard that someone was asking about the player, without having been there. */
  rumours: readonly Rumour[];
  /** Who died in front of the player. */
  seenDead: readonly ContestantId[];
  /** Who killed whom. Not for the UI: it tells more than the player knows. */
  killings: readonly Killing[];
  /** Empty whenever it is the player's turn, as they have been told by then. */
  companionNews: readonly CompanionNews[];
  /** Not for the UI, which has `companionsView` for the player's own companions. */
  groups: readonly Group[];
  /** What people decided and why, oldest first. Not for the UI before the run is over. */
  history: readonly HistoryEntry[];
  /** Keep going after the player dies, until one contestant is left or time runs out. */
  outlivesPlayer: boolean;
  /** Null while the run is going. Once set, nothing in the state changes any more. */
  outcome: Outcome | null;
}

/** A working copy of the state that is safe to change while a turn resolves. Sim internal. */
export interface DraftState extends GameState {
  sites: Site[];
  contestants: Contestant[];
  contacts: Contact[];
  fights: FightRecord[];
  history: HistoryEntry[];
  traces: Record<PlaceId, Trace>;
}
