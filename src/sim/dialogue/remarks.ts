import type { Says } from './types.ts';

/** Words outside the trees. They follow the same rules as `says` in stranger.ts. */

/** How someone is taking a conversation, for a player who is good at reading people. */
export type Mood = 'open' | 'torn' | 'closed' | 'afraid' | 'going' | 'hostile';

/** High Conversation: a clear sign for each mood. */
export const CLEAR_HINTS: Readonly<Record<Mood, readonly Says[]>> = {
  open: [
    { if: { manner: 'hard' }, text: '{Their} shoulders drop. {They} has stopped looking for a way out.' },
    { text: '{They} has come a step closer without noticing.' },
  ],
  torn: [{ text: '{They} starts to say something, then thinks better of it.' }],
  closed: [{ text: '{They} answers, but keeps {their} distance.' }],
  afraid: [{ text: '{They} keeps looking at your hands.' }],
  going: [{ text: '{They} glances over {their} shoulder, at the way out.' }],
  hostile: [{ text: '{They} has gone very still, and is watching your throat.' }],
};

/** Ordinary Conversation: only whether it is going well. */
export const VAGUE_HINTS: Readonly<Record<'well' | 'unsure' | 'badly', readonly Says[]>> = {
  well: [{ text: '{They} seems a little calmer.' }],
  unsure: [{ text: '{They} is hard to read.' }],
  badly: [{ text: '{They} looks tense.' }],
};

/** Low Conversation: nothing to go by. */
export const NO_HINT = "You can't tell what {they} is thinking.";

/** What the player notices about companions. `{who}` is their name, or such as "the woman". */
export const HAPPENINGS = {
  argued: [
    { if: { about: 'food' }, text: '{Who} stops. "We have nothing to eat. Is this your plan?"' },
    { if: { about: 'unequal' }, text: '{Who} stops. "Some of us have more than others. I can count, you know."' },
    { if: { about: 'days' }, text: '{Who} stops. "There are not many days left. You know what that means."' },
    { if: { about: 'slow' }, text: '{Who} stops. "We are too slow like this. We will all pay for it."' },
    { text: '{Who} stops. "This isn\'t working. I want you to know that."' },
  ],
  parted: [
    { if: { about: 'someone' }, text: '"I found who I needed. I\'m going along. Thank you for everything."' },
    { if: { manner: 'hard' }, text: '"This is as far as I go." {Who} turns and walks off.' },
    { text: '"I\'m sorry. I have to go on alone." {Who} turns and leaves.' },
  ],
  gone: [{ text: '{Who} is gone. There was no goodbye.' }],
  'stole-food': [{ text: '{Who} is gone, and so is your food.' }],
  lost: [{ text: 'You have lost sight of {who}.' }],
  died: [{ text: '{Who} is dead.' }],
  fought: [{ text: '{Who} is in a fight with someone.' }],
  hungry: [{ text: '{Who} has nothing left to eat, and asks you for food.' }],
  brought: [{ text: 'Someone your companion knows has found you. {Who} is coming along.' }],
} as const satisfies Record<string, readonly Says[]>;
