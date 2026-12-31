import {
  actionCost,
  collarView,
  companionsView,
  type Action,
  type ContestantId,
  type GameEvent,
  type GameState,
} from '../sim/index.ts';
import type { Click, KeyPress } from './clicks.ts';
import { shortNameOf } from './companionText.ts';
import { directionOf, isConfirmKey } from './controls.ts';
import { SCREEN, type Box } from './screen.ts';
import { formatDuration } from './text.ts';

/** Opening a collar with the code: whose it is, then the four digits. */

type TryCode = Extract<Action, { type: 'open-collar' }>;
type Digits = readonly (number | null)[];

export interface WhoseCollar {
  type: 'collar';
  stage: 'whose';
  /** Index into the collars of `collarView`. */
  choice: number;
}

export interface Keypad {
  type: 'collar';
  stage: 'code';
  wearer: ContestantId;
  digits: Digits;
  /** The digit that up, down and the number keys change. */
  cursor: number;
  /** A code has just been wrong. */
  isWarned: boolean;
}

export type CollarMenu = WhoseCollar | Keypad;

/** What a key or a click leads to. Null for nothing. */
export type CollarStep =
  | { type: 'show'; menu: CollarMenu }
  | { type: 'bag' }
  | { type: 'close' }
  | { type: 'try'; action: TryCode }
  | null;

export const WHOSE_HINTS = 'Up, down: choose   Enter: pick   Esc: back';
export const KEYPAD_HINTS = ['Left, right: pick   Up, down: change', '0-9: type   Enter: try   Esc: back'] as const;
export const WRONG_CODE = 'Wrong code. The collar beeps.';
export const LAST_TRY = ['Last try. A wrong code', 'will set the collar off.'] as const;

function whyNot(isOpen: boolean, isAsleep: boolean): string {
  if (isOpen) return 'open';
  return isAsleep ? 'asleep' : 'too far away';
}

const show = (menu: CollarMenu): CollarStep => ({ type: 'show', menu });

/** A list is only needed if there is someone else to choose. */
const hasList = (state: GameState): boolean => collarView(state).collars.slice(1).some(({ canTry }) => canTry);

function keypad(state: GameState, wearer: ContestantId, entered?: Digits, isWarned = false): Keypad {
  const digits = entered ?? collarView(state).digits;
  // At the digit to be guessed, if there is one.
  const cursor = Math.max(0, collarView(state).digits.indexOf(null));
  return { type: 'collar', stage: 'code', wearer, digits, cursor, isWarned };
}

/** What the bag's key opens. */
export function startCollar(state: GameState): CollarMenu {
  if (hasList(state)) {
    return { type: 'collar', stage: 'whose', choice: collarView(state).collars.findIndex(({ canTry }) => canTry) };
  }
  return keypad(state, state.playerId);
}

function nameOf(state: GameState, wearer: ContestantId): string {
  const companion = companionsView(state).find(({ id }) => id === wearer);
  return companion ? shortNameOf(companion) : 'Your';
}

/** Each collar to choose from, with why it can't be tried if it can't. */
export function collarChoices(state: GameState): { wearer: ContestantId; label: string; canTry: boolean }[] {
  const companions = companionsView(state);
  return collarView(state).collars.map(({ wearer, isOpen, canTry }) => {
    const isOwn = wearer === state.playerId;
    const name = isOwn ? 'Your own' : nameOf(state, wearer);
    const isAsleep = companions.some(({ id, doing }) => id === wearer && doing === 'sleeping');
    return { wearer, label: canTry ? name : `${name}: ${whyNot(isOpen, isAsleep)}`, canTry };
  });
}

function pick(state: GameState, choice: number): CollarStep {
  const chosen = collarChoices(state)[choice];
  return chosen?.canTry ? show(keypad(state, chosen.wearer)) : null;
}

const toCode = (digits: Digits): string | null => (digits.includes(null) ? null : digits.join(''));

function setDigit(menu: Keypad, digit: number, cursor = menu.cursor): CollarStep {
  return show({ ...menu, digits: menu.digits.map((old, i) => (i === menu.cursor ? digit : old)), cursor });
}

/** Up or down by one, from 9 to 0 and back. The cursor goes to that digit. */
export function turnDigit(menu: Keypad, cursor: number, by: 1 | -1): CollarStep {
  // An unknown digit starts at 0 going up, and at 9 going down.
  const from = menu.digits[cursor] ?? (by === 1 ? 9 : 0);
  return setDigit({ ...menu, cursor }, (from + by + 10) % 10);
}

/** `waitFor` is how long the screen still ignores Enter, so that a second press in a hurry costs no try. */
export function collarKey(state: GameState, menu: CollarMenu, { code, key, repeat }: KeyPress, waitFor = 0): CollarStep {
  if (key === 'b' || key === 'B') return { type: 'close' };
  const direction = directionOf(code);
  const isBackward = direction === 'north' || direction === 'west';
  if (menu.stage === 'whose') {
    const { length } = collarView(state).collars;
    if (code === 'Escape') return { type: 'bag' };
    if (direction) return show({ ...menu, choice: (menu.choice + (isBackward ? length - 1 : 1)) % length });
    return isConfirmKey(code) && !repeat ? pick(state, menu.choice) : null;
  }
  if (code === 'Escape') {
    if (!hasList(state)) return { type: 'bag' };
    const choice = collarView(state).collars.findIndex(({ wearer }) => wearer === menu.wearer);
    return show({ type: 'collar', stage: 'whose', choice: Math.max(0, choice) });
  }
  if (direction === 'west' || direction === 'east') {
    return show({ ...menu, cursor: (menu.cursor + (direction === 'west' ? 3 : 1)) % 4 });
  }
  if (direction) return turnDigit(menu, menu.cursor, direction === 'north' ? 1 : -1);
  if (/^[0-9]$/.test(key)) return setDigit(menu, Number(key), Math.min(3, menu.cursor + 1));
  const entered = toCode(menu.digits);
  if (!isConfirmKey(code) || repeat || waitFor > 0 || entered === null) return null;
  return { type: 'try', action: { type: 'open-collar', wearer: menu.wearer, code: entered } };
}

/** A click on a row of the list takes it, and one on a digit moves to it. */
export function collarClick(state: GameState, menu: CollarMenu, choice: number): CollarStep {
  return menu.stage === 'whose' ? pick(state, choice) : show({ ...menu, cursor: choice });
}

/** The keypad again after a wrong code, with what was entered, unless something else has come up. */
export function collarAgain(state: GameState, action: Action, events: readonly GameEvent[]): Keypad | null {
  const isWarned = events.some((event) => event.type === 'collar-warned' && event.contestantId === state.playerId);
  if (action.type !== 'open-collar' || !isWarned || state.outcome !== null) return null;
  if (!collarView(state).collars.some(({ wearer, canTry }) => wearer === action.wearer && canTry)) return null;
  return keypad(state, action.wearer, [...action.code].map(Number), true);
}

export const CELL = { width: 16, height: 15, gap: 8 };
export const ARROW = 5;

/** Where the four cells are under `top`, and what clicks on them and their arrows mean. */
export function digitAreas(top: number): { box: Box; click: Click }[] {
  const step = CELL.width + CELL.gap;
  const first = Math.round((SCREEN.width - 4 * step + CELL.gap) / 2);
  const cellTop = top + ARROW + 4;
  return [0, 1, 2, 3].flatMap((digit) => {
    const x = first + digit * step;
    // Each arrow is clicked anywhere from its cell to the line beyond it, and halfway to the next.
    const reach = { left: x - CELL.gap / 2, width: step, height: ARROW + 4 };
    return [
      { box: { left: x, top: cellTop, width: CELL.width, height: CELL.height }, click: { type: 'choose', choice: digit } },
      { box: { ...reach, top }, click: { type: 'turn-digit', digit, by: 1 } },
      { box: { ...reach, top: cellTop + CELL.height }, click: { type: 'turn-digit', digit, by: -1 } },
    ];
  });
}

/** The words of the keypad. Kept apart from the drawing, so that they can be tested without a screen. */
export function keypadWords(state: GameState, { wearer, digits, isWarned }: Keypad) {
  const player = state.contestants[state.playerId]!;
  const { triesLeft = 0 } = collarView(state).collars.find((collar) => collar.wearer === wearer) ?? {};
  const action = { type: 'open-collar', wearer, code: toCode(digits) ?? '0000' } as const;
  const name = nameOf(state, wearer);
  return {
    title: wearer === state.playerId ? 'Your collar' : `${name}'s collar`,
    warning: isWarned ? WRONG_CODE : null,
    cost: `Tries left: ${triesLeft}   A try takes ${formatDuration(actionCost(player, action))}`,
    lastTry: triesLeft === 1 ? LAST_TRY : [],
  };
}
