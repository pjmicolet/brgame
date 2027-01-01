import type { Action, DoorWay } from './actions.ts';
import type { Question, Startled, ThreatAnswer, ThreatMoment } from './encounters.ts';
import type { GoalStatus } from './goals.ts';
import type { HarbourEvent } from './harbour.ts';
import type { DeathCause, Name } from './people.ts';
import type { GameState, Outcome } from './state.ts';
import type { CompanionHappening, TalkOutcome, Testimony } from './talk.ts';
import type { Compass, ReadingView } from './views.ts';
import type { ContestantId, GunType, Item, ItemType, MedicineType, PlaceId, PlaceKind, Position, ThingKind } from './world.ts';

export type RejectionReason =
  /** Not a well-formed action. */
  | 'invalid-action'
  | 'unknown-contestant'
  /** The run has ended. See `GameState.outcome`. */
  | 'run-over'
  | 'dead'
  /** Not sent out of the base yet. */
  | 'inside'
  /** Busy, or another contestant is due to act first. */
  | 'not-your-turn'
  /** The way is sea, mountain or off the map. */
  | 'blocked'
  /** The base cannot be entered. */
  | 'locked'
  /** Not possible inside a place. Leave it first. */
  | 'in-location'
  /** Only possible inside a place. */
  | 'not-in-location'
  /** This room has no way out of the building. See `Scene.canLeave`. */
  | 'no-way-out'
  /** There is no such thing in this room, no such door, or no such goal that is open. */
  | 'out-of-reach'
  /** They have been through it themselves. See `VisibleThing.isSearched`. */
  | 'already-searched'
  | 'no-food'
  /** They do not carry that kind of medicine. */
  | 'no-medicine'
  | 'full-health'
  /** They do not carry that kind of gun. */
  | 'no-gun'
  | 'gun-full'
  | 'no-ammunition'
  | 'no-collar-tool'
  | 'collar-open'
  | 'not-at-quay'
  | 'no-fuel'
  | 'no-battery'
  | 'boat-full'
  /** Someone chosen for the boat won't or can't come. See `boatView`. */
  | 'cannot-come'
  /** There is someone to deal with first. See `encounterChoices`. */
  | 'in-encounter'
  /** There is nobody there. */
  | 'no-encounter'
  /** Not one of the choices at this point of the encounter. */
  | 'not-a-choice';

/** What an hour of rest does for someone's health. Tiredness never builds up meanwhile. */
export interface RestEffect {
  /** Points of health gained. */
  healed: number;
  /** Why it healed nothing, or null if it did. */
  blockedBy: 'starving' | 'full-health' | null;
}

/** What a sleep does for someone's health, up to the moment they wake. */
export interface SleepEffect {
  /** Points of health gained while they were not starving. What hunger cost them meanwhile is not taken off. */
  healed: number;
  /** Why it healed nothing, or null if it did. `too-short` if they woke before gaining a single point. */
  blockedBy: 'starving' | 'full-health' | 'too-short' | null;
  /** They are starving when they wake. If it healed them all the same, it stopped doing so along the way. */
  endsStarving: boolean;
}

export interface SleepForecast extends SleepEffect {
  /** They would starve to death before they wake. */
  diesOfHunger: boolean;
}

/** Something that happened to one contestant. */
export type ContestantEvent = { contestantId: ContestantId } & (
  /** Sent out of the base. Not sent for whoever leaves at the very start of the run. */
  | { type: 'departed' }
  | {
      type: 'moved';
      from: Position;
      to: Position;
      /** Only for the player: there is a cache on this tile that they have not discovered. */
      onHiddenCache?: true;
    }
  | { type: 'entered'; place: PlaceId; placeKind: PlaceKind }
  | { type: 'changed-room'; room: number }
  | { type: 'left' }
  | {
      type: 'inspected';
      thing: number;
      thingKind: ThingKind;
      /** Everything that was in it, but for wild food, which can be missed. */
      found: readonly Item[];
      /** Someone else had opened it before. */
      wasOpened: boolean;
      /** Ids of hidden sites close by that came to light. Only outdoors. */
      discovered: readonly number[];
      /** There is no wild food here because someone foraged nearby recently. */
      pickedClean: boolean;
      /** Only for the player, and only if there is something to read in it. */
      reading?: ReadingView;
    }
  | { type: 'scanned'; discovered: readonly number[] }
  /** Came close to a large place or got hold of a radar. If the player is told of one, `told-seen` says so instead. */
  | { type: 'learned-of-place'; site: number; how: 'saw' | 'radar'; heldBySoldiers?: true }
  /** Came close for the first time to a place held by soldiers that they knew of already. */
  | { type: 'saw-soldiers-hold'; site: number }
  | ({ type: 'rested' } & RestEffect)
  | { type: 'ate'; food: Item }
  | { type: 'used-medicine'; medicine: MedicineType; healed: number }
  /** `rounds` went into it, and it has `shots` now. */
  | { type: 'loaded-gun'; gun: GunType; rounds: number; shots: number }
  /** What came of a code that the player tried. The collar can be their own. `died` or `companion` follows if it detonated. */
  | { type: 'collar-opened' | 'collar-detonated'; wearer: ContestantId }
  | { type: 'collar-warned'; wearer: ContestantId; triesLeft: number }
  | HarbourEvent
  /** The companion was gone before the player was done, so the collar took no code. */
  | { type: 'collar-unreached'; wearer: ContestantId }
  /** What the player did about companions who slept beside them. */
  | { type: 'woke-companions' | 'left-asleep'; companions: readonly ContestantId[] }
  /** Fell asleep from exhaustion. `slept` or `woken` follows, as with any other sleep. */
  | { type: 'collapsed' }
  | ({ type: 'slept' } & SleepEffect)
  /** Sleep cut short because the dawn announcement named the quadrant they are in. */
  | ({ type: 'woken'; cause: 'zone-announced' } & SleepEffect)
  /** `by`, `weapon` and `inSleep` as in `Death`. */
  | { type: 'died'; cause: DeathCause; by?: ContestantId; weapon?: ItemType | null; inSleep?: true }
  /**
   * The player noticed someone close by. Nothing tells the player when only the other did. Away
   * from the base an `encounter` follows, now or after the one that is going on.
   */
  | { type: 'contact'; otherId: ContestantId; position: Position }
  /** Someone cut short what the player was doing. Only the hours of a rest or sleep still count. */
  | {
      type: 'interrupted';
      action: Action['type'];
      healed: number;
      /** Only there if a rest or sleep healed nothing: why. */
      blockedBy?: NonNullable<SleepEffect['blockedBy']>;
    }
  /** Someone fired a gun, out of sight. Null for the same tile. */
  | { type: 'heard-shots'; direction: Compass | null; isNear: boolean }
  /** Someone is running after the player, who has just come from `room`. Hearing nothing does not mean that nobody is. */
  | { type: 'heard-footsteps'; room: number }
  /** `broke` is the tool, if it did. The door may have been opened by someone else meanwhile. */
  | { type: 'tried-door'; room: number; way: DoorWay; outcome: 'opened' | 'failed' | 'open-already'; broke: ItemType | null }
  /**
   * Someone else tried to break into a room. `through` is the room next to the player that the noise
   * comes from, or their own.
   */
  | { type: 'heard-break-in'; through: number; isNear: boolean; way: Exclude<DoorWay, 'unlock'>; gaveWay: boolean }
  | EncounterEvent
  | ConversationEvent
  /**
   * One of the player's goals was taken on, moved on or ended. `text` says how. It can come between
   * other events of a conversation, or after everything else.
   */
  | { type: 'goal'; goalId: number; what: 'taken' | 'progress' | Exclude<GoalStatus, 'open'>; text: string }
);

/** What was said between the player and `otherId`, or what the player noticed about a companion. */
export type ConversationEvent = { otherId: ContestantId } & (
  /** The player said a line, and this is the answer. What it led to follows. */
  | { type: 'said'; line: string; text: string; reply: string }
  /** How a conversation ended. An `encounter-over` follows, or a `fight-started`. */
  | {
      type: 'talk-over';
      outcome: TalkOutcome;
      /** Only there if a refusal is a warning, as the player keeps asking. Next time may go worse. */
      isWarning?: true;
    }
  /** Comes after everything else that happened in the step. */
  | { type: 'companion'; what: CompanionHappening; text: string }
);

type Side = 'you' | 'them';

/** What happened between the player and `otherId`. */
export type EncounterEvent = { otherId: ContestantId } & (
  /**
   * `text` is what someone says who is after the player for something, or who calls out a warning. For
   * a warning, `warning` is its id in `warningsView`, and `isUnseen` says that the player had not
   * noticed them until they called.
   */
  | { type: 'encounter'; how: EncounterStart; asksForFood: boolean; text?: string; warning?: number; isUnseen?: true }
  /** The player got a better look, without being noticed. */
  | { type: 'watched' }
  /** What someone who was unaware made of the player speaking to them. After `runs` comes the end, or a `ran-off`. */
  | { type: 'startled'; reaction: Startled }
  | { type: 'agreed-to-talk' }
  /** They would rather not, and leave. `text` is what they say, and is not there if they say nothing. */
  | { type: 'would-not-talk'; text?: string }
  | { type: 'told-name'; name: Name }
  | { type: 'told-seen'; seen: Testimony }
  | { type: 'would-not-say'; question: Question }
  | { type: 'gave-food'; food: Item }
  /** The player handed over a weapon, to be left in peace or because they were threatened. */
  | { type: 'gave-weapon'; item: Item }
  | { type: 'got-food'; food: Item }
  | { type: 'no-food-given'; why: 'has-none' | 'will-not-share' }
  /** `text` is what they say, and `items` what they hand over. After running or attacking, more events follow. */
  | { type: 'threat-answered'; answer: ThreatAnswer; text: string; items: readonly Item[] }
  /** Someone who threatens the player says `text`. */
  | { type: 'threatened'; moment: ThreatMoment; text: string }
  | { type: 'fired-round'; weapon: ItemType }
  | { type: 'gun-clicked'; weapon: ItemType }
  /**
   * With surprise on their side, whoever attacked has struck already, and a `struck` follows. Only when
   * the player has caught up with someone (`you-caught-up`) is that first move still up to them.
   */
  | {
      type: 'fight-started';
      /** The side of the attacker. With companions, that need not be the player or `otherId` themselves. */
      by: Side;
      isSurprise: boolean;
      /** What they say as they attack, if they are after the player for something. */
      text?: string;
      /** Only there in a fight with companions: who attacked whom. */
      between?: readonly [ContestantId, ContestantId];
    }
  | {
      type: 'struck';
      by: Side;
      weapon: ItemType | null;
      result: 'missed' | 'light' | 'solid' | 'heavy';
      /** Health lost. Null if it was not the player's. */
      damage: number | null;
      /** That was the last shot. */
      isEmpty: boolean;
      /** It was much harder than usual: a hit on someone who was unaware, or a lucky one with a gun. */
      isCritical?: true;
      /** Only there for a burst: how many of its bullets hit. */
      hits?: number;
      /** Only there if whoever was hit stepped in the way: whom the blow was meant for. */
      meantFor?: ContestantId;
    }
  | { type: 'changed-weapon'; by: Side; weapon: ItemType | null }
  | { type: 'flee-failed'; by: Side }
  /** Someone asked the other to stop. The player answers with `accept-truce`, or anything else to refuse. */
  | { type: 'truce-offered'; by: Side; withFood: boolean }
  /** They would not stop. */
  | { type: 'truce-refused' }
  /** `companion` has talked the others into stopping, and the player has the last word, as after a `truce-offered`. */
  | { type: 'talked-round'; companion: ContestantId }
  /** The player has accepted peace with this one, who gave them the food if it was offered. The others fight on. */
  | { type: 'made-peace'; food: Item | null }
  /** The player killed the last of them. While others fight on, or if a companion did it, it is a `deed`. */
  | { type: 'you-killed'; weapon: ItemType | null }
  /** In a fight with companions: what someone did, if it was not between the player and an opponent. */
  | ({ type: 'deed'; by: ContestantId } & Deeds)
  | { type: 'took'; item: Item }
  /** They are running from the player into `room`. The choices are `chase` and `let-go`. Again after every room. */
  | { type: 'ran-off'; room: number }
  /** The player can go on. Unless it was the player who left, the other person is still close. */
  | { type: 'encounter-over'; how: EncounterEnd }
);

/** Whoever does it is `by`. `otherId` is that person too, or if it is the player, whom it is about. */
export type Deeds =
  | {
      deed: 'struck';
      target: ContestantId;
      weapon: ItemType | null;
      result: 'missed' | 'light' | 'solid' | 'heavy';
      isEmpty: boolean;
      /** This and the next two as in `struck`. */
      isCritical?: true;
      hits?: number;
      meantFor?: ContestantId;
    }
  | { deed: 'killed'; target: ContestantId; weapon: ItemType | null }
  /** From now on takes the blows meant for `target`. */
  | { deed: 'protects'; target: ContestantId }
  | { deed: 'holds-back' }
  /** Before anything else: does not like it that `target`, a companion, attacked. */
  | { deed: 'objects'; target: ContestantId }
  | { deed: 'changed-weapon'; weapon: ItemType | null }
  | { deed: 'asked-to-stop'; withFood: boolean }
  /** Agreed to stop, or not. If all of them do, `encounter-over` or a `truce-offered` follows. */
  | { deed: 'agreed-to-stop' }
  | { deed: 'would-not-stop' }
  | { deed: 'fled' }
  | { deed: 'flee-failed' }
  /** After the fight: a companion took something for themselves, or minds that nothing was left. */
  | { deed: 'took'; item: Item }
  | { deed: 'felt-cheated' };

export type EncounterStart =
  /** A `fight-started` follows. It can be a companion they attacked, or who attacked them. */
  | 'they-attacked'
  | 'you-noticed'
  | 'both-noticed'
  /** They walked up to the player, who had not noticed them. */
  | 'they-approached'
  /** A `threatened` follows. */
  | 'they-threatened'
  | 'you-approached'
  /** The player spoke to them from where they stood. */
  | 'you-called-out'
  /** They noticed the player, who was trying to stay unseen. */
  | 'they-noticed-you'
  /** The player ran after them and has got hold of them. A `fight-started` follows, and the player has the first move. */
  | 'you-caught-up';

export type EncounterEnd =
  /** The player hid, and was not found. */
  | 'hidden'
  | 'slipped-away'
  /** The player went on past them unseen. In a large place, that is up to them now. */
  | 'sneaked-past'
  /** The player turned and went. */
  | 'left'
  /** They moved on while the player was watching. */
  | 'lost-sight'
  /** They turned and went. */
  | 'they-left'
  /** The end of a conversation. */
  | 'parted'
  /** The player got out of a fight, or they did. */
  | 'fled'
  | 'they-fled'
  /** The player did not go after them, or stopped doing so. */
  | 'let-go'
  /** The player went after them, but there is no telling where they went. */
  | 'lost-them'
  /** The player went after them, but they are out of the building. */
  | 'they-got-out'
  | 'truce'
  /** Neither could go on fighting. */
  | 'broke-off'
  /** The player has killed them, and is done with the body. */
  | 'killed'
  | 'they-died';

/** Something that happened during a step, for the UI to describe. In the order it happened. */
export type GameEvent =
  | ContestantEvent
  /** Sent at the start of day 2 and later. Read day 1's announcement from `GameState.zones`. */
  | {
      type: 'dawn';
      /** The day that is starting. */
      day: number;
      active: readonly Position[];
      announced: readonly Position[];
      /** Everyone who died, or whose collar was opened, since the last dawn. Those killed by this dawn's zones come tomorrow. */
      dead: readonly ContestantId[];
      /** How many the organisers take to be left once `dead` is taken off, so it also counts this dawn's victims. */
      remaining: number;
    }
  | { type: 'ended'; outcome: Outcome };

export type StepResult =
  | { ok: true; state: GameState; events: GameEvent[] }
  /** `state` is the same object that was passed in. */
  | { ok: false; state: GameState; reason: RejectionReason };
