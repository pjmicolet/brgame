import { SCREEN, WINDOW } from './screen.ts';

/** Colours and spacing shared by everything drawn over the world. See `doc/style.md`. */

/** Text, bars and small marks. */
export const UI = {
  white: '#f8f8f8',
  grey: '#a0a0b0',
  black: '#000000',
  red: '#f86050',
  green: '#58b848',
  amber: '#f0b030',
  blue: '#88a8f8',
  empty: '#383840',
} as const;

/** The edge around everything, lit from the top left. */
export const STEEL = { outline: '#080c10', light: '#7890a0', face: '#384850', shade: '#182428' } as const;

export const PANEL = {
  /** Behind text of its own, from top to bottom. */
  bands: ['#1c2c74', '#182664', '#121e54', '#0e1844', '#0a1034'],
  /** Over a picture, which shows through. */
  glass: 'rgba(18, 32, 100, 0.76)',
  /** Small labels on a picture. */
  label: '#101c50',
  /** The strip along the top of the picture during an attack, and the edge of a fight. */
  alarm: '#c03028',
} as const;

/** A sheet with something to read on it. */
export const PAPER = { sheet: '#f4ecd4', ink: '#181018', heading: '#704424', rule: '#b8a47c' } as const;

/** Where text starts and ends in the frame. */
export const LEFT = WINDOW.left + 4;
export const RIGHT = SCREEN.width - LEFT;
export const TEXT_WIDTH = RIGHT - LEFT;
/** From the top of one line of text to the next. */
export const LINE = 11;
/** Lines that fit in the panel under a picture, above the table of a fight with everyone in it. */
export const TEXT_LINES = 3;
/** The same outside of a fight, where companions have headings of their own. */
export const textLines = (companions: number): number => (companions > 1 ? 2 : TEXT_LINES);
