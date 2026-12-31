import type { NoteIcon } from './notes.ts';
import type { Box, Point } from './screen.ts';

/** What clicking on a part of the screen means. Most of the time it is the same as pressing a key. */
export type Click =
  /** Named as in the hints on screen: 'Enter', 'Esc', or the letter on the key. */
  | { type: 'press'; key: KeyName }
  /** Take a choice from a list, given by its index. */
  | { type: 'choose'; choice: number }
  /** Aim at one of several opponents. */
  | { type: 'aim'; target: number }
  | { type: 'icon'; icon: NoteIcon }
  /** Turn to someone who travels with the player. */
  | { type: 'talk-to'; companion: number }
  /** Turn one digit of the keypad of a collar up or down. */
  | { type: 'turn-digit'; digit: number; by: 1 | -1 }
  /** Move the cursor of the island map to here. */
  | { type: 'point-on-map' };

/** Names that hints use for keys, and what the browser calls those. Letters stand for themselves. */
const NAMED_KEYS = {
  Enter: 'Enter',
  Esc: 'Escape',
  Tab: 'Tab',
  Backspace: 'Backspace',
  Left: 'ArrowLeft',
  Right: 'ArrowRight',
} as const;
type NamedKey = keyof typeof NAMED_KEYS;
export type KeyName = NamedKey | (string & {});

const isNamedKey = (name: string): name is NamedKey => Object.hasOwn(NAMED_KEYS, name);

/** The parts of a key press that the game looks at. */
export interface KeyPress {
  readonly code: string;
  readonly key: string;
  readonly repeat: boolean;
  readonly shiftKey: boolean;
}

export function pressOf(name: KeyName): KeyPress {
  const [code, key] = isNamedKey(name) ? [NAMED_KEYS[name], NAMED_KEYS[name]] : [`Key${name}`, name];
  return { code, key, repeat: false, shiftKey: false };
}

export interface Hint {
  text: string;
  /** Null for text between hints, or about keys that have no use as something to click. */
  key: KeyName | null;
}

/**
 * Take a line of key hints apart, such as "Enter: go on   Esc: skip" or "Enter to sleep, Esc to
 * stay up". Joined together again, the texts make up the whole line.
 */
export function splitHints(line: string): Hint[] {
  return line.split(/( {3}|, )/).map((text) => ({ text, key: keyIn(text) }));
}

function keyIn(text: string): KeyName | null {
  const word = /^([A-Za-z]+)(?=:| |$)/.exec(text)?.[1] ?? '';
  if (/^[A-Z]$/.test(word)) return word;
  const name = word.charAt(0).toUpperCase() + word.slice(1);
  return isNamedKey(name) ? name : null;
}

/** Parts of the screen that can be clicked. Filled in while drawing, so it always fits what is shown. */
export class Clicks {
  private areas: { box: Box; click: Click }[] = [];

  /** Call before drawing something that covers the rest, so that only its own parts can be clicked. */
  clear(): void {
    this.areas = [];
  }

  /** Later areas lie on top of earlier ones. */
  add(box: Box, click: Click): void {
    this.areas.push({ box, click });
  }

  at({ x, y }: Point): Click | null {
    const isIn = ({ left, top, width, height }: Box) =>
      x >= left && y >= top && x < left + width && y < top + height;
    return this.areas.findLast(({ box }) => isIn(box))?.click ?? null;
  }
}
