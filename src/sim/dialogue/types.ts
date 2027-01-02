import type { Admission, EncounterView, Feeling, GoalKind, GoalNews, GoalReason, Outlook, Quality, TalkOutcome, Testimony, Value, WrongKind } from '../types.ts';

/** What dialogue is made of. How to write it is in doc/dialogue.md. */

/** How someone comes across, worked out from who they are and what they have been through. */
export type Manner = 'frightened' | 'friendly' | 'hard' | 'grieving' | 'plain';
export type Level = 'low' | 'middle' | 'high';

/** What the player says to someone who holds something against them. */
export type OwnAnswer = 'admitted' | 'denied';

/** Everything a condition can ask about. "You" is the player, and the rest is the other person. */
export interface Facts extends Readonly<Record<Quality, Level>> {
  manner: Manner;
  value: Value;
  refusesToKill: boolean;
  goal: GoalKind | 'none';
  goalWhy: GoalReason | 'none';
  outlook: Outlook;
  /** What they feel about the player. */
  likes: Level;
  trusts: Level;
  fears: Level;
  health: NonNullable<EncounterView['condition']>;
  /** Hungry, with nothing to eat. */
  hungry: boolean;
  /** Has killed someone. */
  killed: boolean;
  /** Has companions with them, besides the player. */
  company: boolean;
  /** Wants to find someone who is alive as far as they know. */
  seeking: boolean;
  /** Travels with the person they want to protect. */
  guarding: boolean;
  /** Someone they cared about died not long ago, and they know it. */
  lost: boolean;
  day: number;
  night: boolean;
  /** The player has had an encounter with them before. */
  met: boolean;
  /** How their last conversation with the player ended. */
  last: TalkOutcome | 'none';
  /** The player watched them first. */
  watched: boolean;
  /** They walked up to the player. */
  cameToTalk: boolean;
  /** The id of the line that the player has just said, and '' at the opening. */
  said: string;
  /** Whether the player knows their name, or has asked in vain. */
  name: 'unknown' | 'told' | 'refused';
  /** What they answered when asked what they have seen. */
  news: 'none' | 'refused' | 'killer' | Testimony['kind'];
  /** What the player really knows of the person they are seeking. */
  sought: 'unknown' | 'seen' | 'heard' | 'with-you' | 'killed';
  /** The name of the person they are seeking was read out at dawn, and they have not heard. */
  soughtDead: boolean;
  /** Whether they know of a place where that person was. */
  soughtLast: 'known' | 'unknown';
  /**
   * The player said they would look for someone for them. `dropped` is while they do not know that
   * the player has given up, and `over` is once it is settled.
   */
  helping: 'none' | 'open' | 'dropped' | 'over';
  /** What they know themselves of the person the player looks for. `none` if there is no such goal. */
  missing: 'none' | 'looking' | 'dead' | 'found';
  /** They take that person for dead, who is alive with an open collar. */
  mournsLiving: boolean;
  /** The most important thing the player can tell them about that person, and has not yet. */
  word: GoalNews;
  /** How they took what the player told them in the end. */
  reaction: 'none' | 'well' | 'badly';
  /** They will stay around for word from the player. */
  waiting: boolean;
  /** Someone else asked the player to find a person, and it is them, or they fit. They do not know. */
  wanted: 'no' | 'maybe' | 'known';
  /** What it came to when the player told them so. */
  found: 'none' | 'wrong-person' | 'glad' | 'unwilling';
  /** The player helped them and someone else to find each other, and how they felt about that person. */
  reunited: 'no' | 'glad' | 'unwilling';
  /** The player looks for someone for somebody else, and can ask this person about it. */
  searching: boolean;
  /** They said no not long ago, and nothing has changed. Asking them to join now is insisting. */
  insisting: boolean;
  /** They have told the player to stop asking, and it still holds. */
  warned: boolean;
  /**
   * The player has just insisted. `warned`: now they say to stop. `again`: they had said so before.
   * `gave-in`: it worked.
   */
  insisted: 'no' | 'warned' | 'again' | 'gave-in';
  /** What stood in the way when they were asked to join, besides themselves. */
  obstacle: 'none' | 'no-room' | 'their-companion' | 'your-companion';
  /** Whom they have something to settle with, if that is their goal. */
  score: 'none' | 'you' | 'other';
  /** What they are after the player for. `none` if they are not. The next five are about that as well. */
  wrong: 'none' | WrongKind;
  /** How badly the player hurt them, if that is what it was. `grave`: left for dead. */
  harm: 'none' | 'some' | 'grave';
  /** Who started it: the player's side, their own, or the person who was killed, by attacking the player. */
  blame: 'unknown' | 'you' | 'them' | 'victim';
  /** Someone else told them that it was the player. */
  wasTold: boolean;
  /** They had nothing to eat after their food was taken, and it cost them health. */
  starved: boolean;
  /** They have said so to the player before. */
  accused: boolean;
  /** What the player told them about it in an earlier talk. */
  answered: OwnAnswer | 'nothing';
  /** They are looking for someone else who wronged them. */
  hunting: boolean;
  /** They are about to ask the player about that person. */
  asking: boolean;
  /** What the player really knows of that person. `unknown` also if there is nobody. */
  prey: 'unknown' | 'seen' | 'heard' | 'with-you' | 'killed';
  /** They are telling the player that someone was asking about them. The next four are about that person. */
  warning: boolean;
  hunterNamed: boolean;
  hunterHurt: boolean;
  hunterArmed: boolean;
  /** They only heard of it from someone who was asked. */
  hearsay: boolean;
  /** What they would say that they answered. `silent`: they would rather not tell. */
  warner: 'none' | 'silent' | Admission;
  youArmed: boolean;
  /** Has food to give. */
  youFood: boolean;
  youAlone: boolean;
  youHurt: boolean;
  /** `attackers` if everyone the player killed had attacked first. */
  youKilled: 'nobody' | 'attackers' | 'others';
  /** For companions: they are happy enough to stay, or mean to leave without telling. */
  content: boolean;
  leaving: boolean;
  /** They mean to kill someone in their group, and the player has not yet asked what is wrong. */
  plotting: boolean;
  /** The player could have noticed something of that, and has not asked. The plan may be gone by now. */
  hinted: boolean;
  /** Not long ago the player asked, or they dropped the plan by themselves after a hint. It never says which way it went. */
  cagey: boolean;
  /** They have given up a plan to kill the player. */
  relented: boolean;
  /** They woke up to find that the player had gone on without them, and the two have not talked since. */
  leftAsleep: boolean;
  /** They suspect the player of having killed a companion. */
  wary: boolean;
  /** For an argument: what it is about. `food`: nobody has any. `unequal`: someone else has more. For leaving: `someone` they want to be with. */
  about: 'none' | 'food' | 'unequal' | 'days' | 'slow' | 'threats' | 'someone' | 'other';
}

/** All of these have to hold. A list means any one of them. */
export type When = {
  readonly [K in Exclude<keyof Facts, 'day'>]?: Facts[K] | readonly Facts[K][];
} & { readonly day?: number | { readonly from?: number; readonly to?: number } };

interface Conditional {
  readonly if?: When;
}

/** One way to say something. Of those that apply, the one with the most conditions is used. */
export interface Says extends Conditional {
  readonly text: string;
}

/** For words that may come again soon. */
export interface VariedSays extends Says {
  /** Other ways to say it, which take turns with `text`. */
  readonly or?: readonly string[];
}

/** What a line does to how they feel. Chosen in the same way. */
export type Feels = Conditional & Readonly<Partial<Feeling>>;

export interface Line extends Conditional {
  /** Never change this, since replays refer to it. The text can change at any time. */
  readonly id: string;
  readonly text: string;
  readonly feels?: Feels | readonly Feels[];
  /** Said again in a later conversation, it has its effect again. */
  readonly countsAgain?: true;
  /** Something that happens along with it, by the ordinary rules. */
  readonly does?: 'ask-name' | 'ask-seen' | 'give-food' | 'ask-what-is-wrong' | HuntDeed | GoalDeed;
  /** The next node. For a line that asks them to join, or to let go of their revenge, a node for each answer. */
  readonly to: string | Join | Peace | Settling;
  /** Remembered by someone who is after the player: see `answered`. */
  readonly answers?: OwnAnswer;
}

export type Join = { readonly joins: string; readonly 'not-yet': string; readonly refuses: string };
/** Only for someone who is after the player. */
export type Peace = { readonly peace: string; readonly attacks: string; readonly leaves: string };
/** The same in a second talk, which leaves nothing open. */
export type Settling = { readonly peace: string; readonly attacks: string; readonly 'gives-up': string };

/** What a line can do about people who are after someone. */
export type HuntDeed =
  /** Hand over the best weapon the player has. */
  | 'give-weapon'
  /** Ask what they said to the one who was asking. They answer with `warner`. It needs `warning`. */
  | 'ask-answer'
  /** Say where the person they are looking for is or was, that the player has not seen them, or nothing. */
  | 'tell-prey'
  | 'deny-prey'
  | 'keep-prey';

/** What a line can do about the goals that the player takes on for others. */
export type GoalDeed =
  /** Promise to look for the person they are seeking. */
  | 'take-goal'
  /** Ask them to wait for word. Whether they will is up to them: see `waiting`. */
  | 'ask-to-wait'
  /** Bring up the person they asked for. It needs `helping`. */
  | 'raise-goal'
  /** Tell them what `word` says, or where the player met that person. */
  | 'tell-word'
  | 'tell-met'
  /** Tell them that the person they mourn is alive. It needs `mournsLiving`. */
  | 'tell-alive'
  /** They know already. That settles it. */
  | 'settle-goal'
  | 'drop-goal'
  /** Tell them that someone is looking for them. It needs `wanted`, and `found` says how it went. */
  | 'tell-wanted'
  /** Tell them where the one who looks for them is. */
  | 'tell-where'
  /** Ask whether they have seen the person the player looks for. The answer is in `news`. */
  | 'ask-missing'
  /** Tell them that the person they are seeking is dead. */
  | 'tell-death'
  /** Tell them where that person is or was. It needs `sought`. */
  | 'tell-sighting';

export type Node =
  | { readonly says: readonly VariedSays[]; readonly lines: readonly Line[] }
  /** The conversation is over. */
  | { readonly says: readonly VariedSays[]; readonly end: TalkOutcome };

export interface Tree {
  readonly start: string;
  /** Where a line that goes down badly leads, if they have had enough. Without these, they never do. */
  readonly leaves?: string;
  readonly attacks?: string;
  /** Nodes where they may bring up something of their own, in place of what a line leads to. */
  readonly detours?: Readonly<Record<string, { readonly warning: string; readonly asks?: string }>>;
  readonly nodes: Readonly<Record<string, Node>>;
}
