import { drawText } from './font.ts';
import { textWidth } from './glyphs.ts';
import { SCREEN, TOP_BAR_HEIGHT, VIEW_HEIGHT } from './screen.ts';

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

export interface DialogLine {
  text: string;
  colour: string;
}

/** Centred lines in a box just big enough for them, in the middle of the world view. */
export function drawDialog(context: CanvasRenderingContext2D, lines: readonly DialogLine[]): void {
  const width = Math.max(...lines.map(({ text }) => textWidth(text))) + 24;
  const height = lines.length * LINE + 15;
  const left = Math.round((SCREEN.width - width) / 2);
  const top = Math.round((TOP_BAR_HEIGHT + VIEW_HEIGHT - height) / 2) - 12;
  drawBox(context, left, top, width, height);
  lines.forEach(({ text, colour }, i) => {
    const x = Math.round((SCREEN.width - textWidth(text)) / 2);
    drawText(context, text, x, top + 9 + i * LINE, colour);
  });
}
