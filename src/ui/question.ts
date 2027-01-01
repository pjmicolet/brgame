import type { Action } from '../sim/index.ts';
import type { KeyPress } from './clicks.ts';
import { directionOf, isConfirmKey } from './controls.ts';
import type { Risk } from './danger.ts';
import type { Waste } from './waste.ts';

/**
 * Asking whether to go through with something that would kill the player, or do nothing for them.
 * It often comes up while they are holding or tapping a key, which must not answer it.
 */

/** Not doing it always comes first, and is what the question opens with. */
export const BACK = 0;
export const GO_ON = 1;
export type QuestionChoice = typeof BACK | typeof GO_ON;

/** How long after it opens a question takes no answer but Esc. */
export const QUESTION_MS = 500;

export const QUESTION_HINTS = 'Up, down: choose   Enter: do it   Esc: go back';

export type Answer<Choice extends number = QuestionChoice> =
  | { type: 'choose'; choice: Choice }
  | { type: 'back' }
  | { type: 'go-on' }
  /** Still pressing keys from before it opened: start waiting again. */
  | { type: 'wait' };

/** What a key does to a question, or null for nothing. `waitFor` is what is left of `QUESTION_MS`. */
export function answerQuestion(choice: QuestionChoice, press: KeyPress, waitFor: number): Answer | null {
  return answerList(choice, press, waitFor, GO_ON) as Answer | null;
}

/** The same for a question with more answers than two, which are numbered up to `last`. The first is `BACK`. */
export function answerList(choice: number, { code, repeat }: KeyPress, waitFor: number, last: number): Answer<number> | null {
  if (repeat) return null;
  if (code === 'Escape') return { type: 'back' };
  const direction = directionOf(code);
  if (waitFor > 0) return direction ? { type: 'wait' } : null;
  // It does not go round, so that pressing the same key again never comes back to the deadly choice.
  const by = direction === 'south' || direction === 'east' ? 1 : -1;
  if (direction) return { type: 'choose', choice: Math.min(last, Math.max(BACK, choice + by)) };
  if (isConfirmKey(code)) return { type: choice === BACK ? 'back' : 'go-on' };
  return null;
}

/** Clicking on an answer gives it. Pointing at one does nothing, so that a nudge of the mouse never sets up the next Enter. */
export function answerClick(choice: number, waitFor: number): Answer | null {
  if (waitFor > 0) return null;
  return { type: choice === GO_ON ? 'go-on' : 'back' };
}

type Labels = readonly [back: string, goOn: string];

export function dangerLabels(action: Action, risk: Risk): Labels {
  switch (action.type) {
    case 'move':
      return ['Turn back', risk === 'enters-zone' ? 'Walk in and die' : 'Walk on and die'];
    case 'rest':
      return ['Do not rest', 'Rest and die'];
    case 'sleep':
      return ['Do not sleep', 'Sleep and die'];
    case 'inspect':
    case 'search-around':
      return ['Do not search', 'Search and die'];
    case 'scan':
      return ['Do not look around', 'Look around and die'];
    case 'eat':
      return ['Do not eat', 'Eat and die'];
    case 'open-door':
      return ['Leave the door', 'Try and die'];
    case 'load-gun':
      return ['Do not load', 'Load and die'];
    case 'enter':
      return ['Stay outside', 'Go in and die'];
    case 'leave':
    case 'go':
      return ['Stay here', 'Go and die'];
    case 'watch':
      return ['Do not wait', 'Keep watching and die'];
    case 'hide':
      return ['Do not hide', 'Hide and die'];
    case 'slip-away':
    case 'flee':
      return ['Do not run', 'Get away and die'];
    default:
      return ['Do something else', 'Do it and die'];
  }
}

export function wasteLabels({ type }: Action, waste: Waste): Labels {
  if (waste === 'starve-to-death') return ['Stay up', 'Sleep and die'];
  if (type === 'rest') return ['Do not rest', 'Rest anyway'];
  if (type === 'eat') return ['Keep the food', 'Eat anyway'];
  if (type === 'sleep') return ['Stay up', 'Sleep anyway'];
  return ['Do something else', 'Do it anyway'];
}
