import type { ContestantId, Ticks } from './world.ts';

/** What became of someone who lost hope. `steady` for everyone else. */
export type Outlook =
  | 'steady'
  /** Wants people around, even those they would have refused before. */
  | 'seek-company'
  /** No longer looks for anything. */
  | 'give-up'
  /** No longer careful about anything. */
  | 'take-risks';

/** Something someone went through by themselves. */
export type SoloKind =
  /** Hunger began to cost them health. */
  | 'starving'
  /** Found food when they were starving. */
  | 'saved-by-food'
  /** Got out of an area shortly before it closed. */
  | 'close-call'
  /** Came to search a building and found it had been gone through. */
  | 'already-searched'
  /** Woke up to find that someone had taken their food. They do not know who. */
  | 'robbed'
  /** Days without company, for someone who minds, or who does not. */
  | 'lonely'
  | 'at-peace'
  | 'found-weapon'
  /** Has as much food as they wanted. */
  | 'stocked-up'
  /** Things they did for their goal: hiding, looking for someone, for a way off, or for answers. */
  | 'holed-up'
  | 'searched-for'
  | 'scouted-coast'
  | 'watched-base';

/** What `who` did for or to the one remembering. For `death`, `who` died. */
export type SocialKind =
  /** Spent a day at their side. */
  | 'stood-by'
  | 'shared-food'
  /** Gave them their last food. */
  | 'gave-last-food'
  | 'refused-food'
  | 'argued'
  | 'turned-away'
  /** Left openly. */
  | 'parted'
  /** Left while they slept. */
  | 'slipped-away'
  | 'stole-food'
  | 'attacked'
  /** Demanded something from them by threat. */
  | 'threatened'
  /** The same, and they handed it over. */
  | 'robbed-by'
  /** Threatened them with a gun, and gave up when they said it was empty. */
  | 'backed-down'
  /** Their gun turned out to be empty. */
  | 'saw-empty'
  /** Threatened someone else, which they did not like. */
  | 'threatened-someone'
  /** Attacked someone who was with them, or killed them. */
  | 'attacked-companion'
  | 'killed-companion'
  /** Killed someone they cared about who was not with them. They saw it, or were told by someone who did. */
  | 'killed-dear'
  /** Was there when a companion was killed or went missing, and may have done it. More often for being surer. */
  | 'suspected'
  /** Fought on their side, shielded them or spoke up for them. */
  | 'stood-up-for'
  /** The one remembering did that for them. */
  | 'fought-beside'
  /** Stayed out of it, or ran, while they were fighting. */
  | 'left-alone'
  /** Was left behind like that by the one remembering. */
  | 'left-them'
  /** Attacked someone for no reason that they accept, or someone they care about. */
  | 'needless-attack'
  | 'attacked-dear'
  /** Kept everything that they had won together. */
  | 'left-with-nothing'
  /** Stopped fighting them when they could have gone on. */
  | 'made-peace'
  /** Did what they said they would: looked for someone for them, or brought someone to them. */
  | 'helped'
  /** Said they would look for someone, and did not, or not well enough. */
  | 'let-down'
  /** Led someone to them whom they had not wanted to see. */
  | 'gave-away'
  /** `who` is dead. */
  | 'death';

export type MemoryKind = SocialKind | SoloKind;

export interface Memory {
  kind: MemoryKind;
  /** Null for what they went through by themselves. */
  who: ContestantId | null;
  /** The last time it happened. */
  time: Ticks;
  /** How often it has. */
  count: number;
}
