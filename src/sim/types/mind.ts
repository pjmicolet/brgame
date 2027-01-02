import type { BaseKind, Modifier, Traits } from './character.ts';
import type { Clash, Reason, VisitKind } from './history.ts';
import type { Experience, Outlook } from './memories.ts';
import type { Feeling, Goal, Past, Value } from './people.ts';
import type { Deed, Revenge, Search } from './revenge.ts';
import type { ContestantId, Item, PlaceId, Position, Ticks } from './world.ts';

/** People who travel together. */
export interface Group {
  /** In order of id. At least two. */
  members: readonly ContestantId[];
  leader: ContestantId;
}

/** Why someone would think again about the company they keep. */
export type Concern = 'new-day' | 'food-short' | 'slowed-down' | 'clash' | 'death' | 'suspicion';

/** A companion who was killed while they slept, and everyone else who was there. */
export interface Loss {
  victim: ContestantId;
  suspects: readonly ContestantId[];
}

export interface Plot {
  victim: ContestantId;
  since: Ticks;
  reasons: readonly Reason[];
  /** What they had against the victim then, in points. Less than nothing if they liked them. */
  hostility: number;
  /** When the player could last notice something, and how often. */
  hinted: { at: Ticks; times: number } | null;
  /** The player has asked what is wrong since then, which they can do once for each plan. */
  isAsked?: true;
  /**
   * What feelings and hunger said for it when the player's one chance had gone by. It counts from
   * then on in place of what they feel now, so nothing the player does can sway them.
   */
  firm?: readonly { points: number; reason: Reason }[];
}

export interface GivenUpPlan {
  victim: ContestantId;
  at: Ticks;
  /** Has planned it once more since, out of desperation. */
  hadLastResort: boolean;
}

/** Who an NPC is, and what they remember and intend. Sim internal, and never for the UI. */
export interface Mind {
  base: BaseKind;
  /** As they were made, and never changed. Ask `qualityOf` what they are like by now. */
  traits: Traits;
  /** Those in force, oldest first. Never changed in place: see `qualityOf`. */
  modifiers: readonly Modifier[];
  value: Value;
  /** Null for killers and the joker. Ask own-goals.ts about it. */
  goal: Goal | null;
  /** Only while their goal is a `kill` that they have taken up during the run. */
  revenge: Revenge | null;
  /** How the search for anyone at all is going. Only for the killers. */
  prowl?: Search;
  past: Past;
  outlook: Outlook;
  /** How they felt about people to begin with. Memories come on top: see `feelingToward`. */
  feelings: readonly (Feeling & { toward: ContestantId })[];
  /** Everything they lived through, oldest first. Never changed in place: see `memoriesOf`. */
  experiences: readonly Experience[];
  /** Has decided to leave the group as soon as the others sleep. */
  plan: { type: 'slipped-away' | 'stole-food'; reasons: readonly Reason[] } | null;
  /** Means to kill a companion in their sleep. */
  plot?: Plot;
  /** The last day on which they thought about doing that. */
  plottedOn?: number;
  /** The last one for each person. */
  givenUpPlans?: readonly GivenUpPlan[];
  /** The player noticed something and has not asked about it. This can outlast the plan. */
  isHintOpen?: boolean;
  /** When the player last asked them what is wrong. */
  confrontedAt?: Ticks;
  /** The last day on which each concern made them think again. */
  weighed: Readonly<Partial<Record<Concern, number>>>;
  /** Their last visit to a large place. */
  visit: Visit | null;
  /** When their last visit to each large place was over, by site. Those they never set out for are left out. */
  visitedAt: Readonly<Record<number, Ticks>>;
  /** Someone breaking in, until they have forgotten about it. */
  noise?: HeardNoise;
  /** What they disagree with the leader about, until they have weighed it. */
  clash: Clash | null;
  /** Why they last kept away from someone. */
  keptAwayFor: Reason | null;
  /** When they last asked for food. */
  askedAt: Ticks | null;
  /** The same, if it was the player they asked and it is still open whether they get any. */
  askedPlayerAt: Ticks | null;
  /** Stays around here for word from the player. */
  waiting: Waiting | null;
  /** Since when they have had no company, or since they last felt it. */
  aloneSince: Ticks;
  /** Has lost health to hunger and not eaten since. */
  isStarving: boolean;
  /** Their food was taken in their sleep, and they have yet to find out. */
  isRobbed: boolean;
  /** The player has gone on without them on purpose, and they have yet to wake up. */
  isLeftAsleep?: true;
  /** The player has woken them to come along. Only holds while they are together and the player is up. */
  staysUpUntil?: Ticks;
  /** Companions killed in their sleep, until they wake up and notice. */
  missed: readonly Loss[];
  /** Was in an area about to close when they were last free. */
  inClosingArea: boolean;
  /** Something they just did for the first time or in a new place, until it is recorded. */
  deed: Deed | null;
  /** Places they have gone into, and areas where they did something for their goal. */
  entered: readonly PlaceId[];
  pursued: readonly Position[];
  /** The last day whose dawn announcement they have taken in. */
  newsDay: number;
  /** Quadrants where they have looked for the person they want to find. */
  looked: readonly Position[];
  /** When they last looked around for hidden sites, which takes no time. */
  lookedAroundAt?: Ticks;
  /** Steps left to where they are going, one letter each: n, e, s or w. */
  route: string;
  /** Whether they missed which areas close next, and the dawn until which that holds. */
  announcement: { isMissed: boolean; until: Ticks };
  /** How long to wait outside the base for someone. Null before leaving it. */
  lingerUntil: Ticks | null;
  /** Whether they have left the surroundings of the base in a direction of their own. */
  hasScattered: boolean;
  /** How the search they just finished went. Null after anything else. */
  searched: { found: readonly Item[]; pickedClean: boolean } | null;
  /** Rooms of the place they are in that they are done with. */
  finishedRooms: readonly number[];
  /** The last few areas that they foraged and will not go back to, oldest first. */
  foraged: readonly { position: Position; range: number }[];
  /** Ids of sites they have given up on. */
  finishedSites: readonly number[];
  /** Where to look for a companion who is out of sight. */
  companionSeenAt: Position | null;
  /** Since when no companion has been in sight. Null while one is. */
  outOfSightSince: Ticks | null;
}

export interface Visit {
  kind: VisitKind;
  /** Id of the large place. */
  site: number;
  stage: 'on-the-way' | 'inside' | 'over';
  /** When this stage began. */
  since: Ticks;
  /** Why they are on their way out. Null while they mean to stay. */
  ending: Reason | null;
  /** How often they have tried to open a door without the keys. */
  doorTries?: number;
}

export interface HeardNoise {
  /** Where it came from. */
  place: PlaceId;
  room: number;
  response: 'went-to-look' | 'kept-clear' | 'made-off';
  /** Rooms where they have been to look. More noise from there does not bring them back. */
  lookedIn: readonly number[];
  until: Ticks;
}

export interface Waiting {
  position: Position;
  until: Ticks;
}

/** Someone on the run inside a large place, from room to room. */
export interface Flight {
  runner: ContestantId;
  /** Whom they ran from. */
  from: ContestantId;
  since: Ticks;
  /**
   * Who is after them, always one room behind while the runner is in a room. Null if nobody is. The
   * player must not be told.
   */
  pursuer: ContestantId | null;
  /** How many rooms they have run into. */
  rooms: number;
  /** Why the pursuer went after them. */
  reasons: readonly Reason[];
}
