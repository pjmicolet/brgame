import type { EncounterView, Feeling, GoalKind, GoalNews, Outlook, TalkOutcome, Testimony, Trait, Value } from '../types.ts';

/** What dialogue is made of. How to write it is in doc/dialogue.md. */

/** How someone comes across, worked out from who they are and what they have been through. */
export type Manner = 'frightened' | 'friendly' | 'hard' | 'grieving' | 'plain';
export type Level = 'low' | 'middle' | 'high';

/** Everything a condition can ask about. "You" is the player, and the rest is the other person. */
export interface Facts extends Readonly<Record<Trait, Level>> {
  manner: Manner;
  value: Value;
  goal: GoalKind;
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
  /** For an argument: what it is about. `food`: nobody has any. `unequal`: someone else has more. For leaving: `someone` they want to be with. */
  about: 'none' | 'food' | 'unequal' | 'days' | 'slow' | 'someone' | 'other';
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

/** What a line does to how they feel. Chosen in the same way. */
export type Feels = Conditional & Readonly<Partial<Feeling>>;

export interface Line extends Conditional {
  /** Never change this, since replays refer to it. The text can change at any time. */
  readonly id: string;
  readonly text: string;
  readonly feels?: Feels | readonly Feels[];
  /** Something that happens along with it, by the ordinary rules. */
  readonly does?: 'ask-name' | 'ask-seen' | 'give-food' | GoalDeed;
  /** The next node, or for a line that asks them to join, a node for each answer. */
  readonly to: string | { readonly joins: string; readonly 'not-yet': string; readonly refuses: string };
}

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
  | { readonly says: readonly Says[]; readonly lines: readonly Line[] }
  /** The conversation is over. */
  | { readonly says: readonly Says[]; readonly end: TalkOutcome };

export interface Tree {
  readonly start: string;
  /** Where a line that goes down badly leads, if they have had enough. Without these, they never do. */
  readonly leaves?: string;
  readonly attacks?: string;
  readonly nodes: Readonly<Record<string, Node>>;
}
