import { SCREEN } from './screen.ts';

/** Colours and frames shared by everything drawn over the world. */
export const UI = {
  white: '#f8f8f8',
  grey: '#a0a0b0',
  dim: '#606070',
  black: '#000000',
  red: '#e04840',
  green: '#58b848',
  amber: '#f0b030',
  blue: '#88a8f8',
  empty: '#383840',
} as const;

export const LEFT = 8;
export const RIGHT = SCREEN.width - LEFT;
/** From the top of one line of text to the next. */
export const LINE = 12;

/** A black box with a rounded white border. */
export function drawBox(
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
): void {
  context.fillStyle = UI.black;
  context.fillRect(x, y, width, height);
  context.fillStyle = UI.white;
  context.fillRect(x + 3, y + 1, width - 6, 2);
  context.fillRect(x + 3, y + height - 3, width - 6, 2);
  context.fillRect(x + 1, y + 3, 2, height - 6);
  context.fillRect(x + width - 3, y + 3, 2, height - 6);
}
