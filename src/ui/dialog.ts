import { drawBox } from './frame.ts';
import type { Clicks, KeyName } from './clicks.ts';
import { textWidth } from './glyphs.ts';
import { drawHints } from './hints.ts';
import { SCREEN } from './screen.ts';
import { LINE } from './style.ts';

export interface DialogLine {
  text: string;
  colour: string;
  /** Keys that its left and right half stand for. */
  sides?: readonly [left: KeyName, right: KeyName];
}

/** Centred lines in a box just big enough for them, a little above the middle of the screen. */
export function drawDialog(
  context: CanvasRenderingContext2D,
  clicks: Clicks,
  lines: readonly DialogLine[],
): void {
  clicks.clear();
  const width = Math.max(...lines.map(({ text }) => textWidth(text))) + 24;
  const height = lines.length * LINE + 18;
  const left = Math.round((SCREEN.width - width) / 2);
  const top = Math.round((SCREEN.height - height) / 2) - 12;
  drawBox(context, { left, top, width, height });
  lines.forEach(({ text, colour, sides }, i) => {
    const x = Math.round((SCREEN.width - textWidth(text)) / 2);
    const y = top + 10 + i * LINE;
    drawHints(context, clicks, text, x, y, colour);
    sides?.forEach((key, side) => {
      const half = Math.ceil(textWidth(text) / 2) + 4;
      clicks.add({ left: x - 4 + side * half, top: y - 2, width: half, height: LINE }, { type: 'press', key });
    });
  });
}
