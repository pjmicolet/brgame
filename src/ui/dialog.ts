import { drawBox } from './frame.ts';
import type { Clicks, KeyName } from './clicks.ts';
import { drawText } from './font.ts';
import { textWidth } from './glyphs.ts';
import { drawHints } from './hints.ts';
import { SCREEN } from './screen.ts';
import { LINE, UI } from './style.ts';

export interface DialogLine {
  text: string;
  colour: string;
  /** Keys that its left and right half stand for. */
  sides?: readonly [left: KeyName, right: KeyName];
  /** One of a list to choose from. These line up on the left. */
  option?: { index: number; isChosen: boolean };
}

/** Centred lines in a box just big enough for them, a little above the middle of the screen. */
export function drawDialog(
  context: CanvasRenderingContext2D,
  clicks: Clicks,
  lines: readonly DialogLine[],
): void {
  clicks.clear();
  // Room for the mark beside the longest of a list to choose from.
  const width = Math.max(...lines.map(({ text, option }) => textWidth(text) + (option ? 8 : 0))) + 24;
  const height = lines.length * LINE + 18;
  const left = Math.round((SCREEN.width - width) / 2);
  const top = Math.round((SCREEN.height - height) / 2) - 12;
  drawBox(context, { left, top, width, height });
  const optionWidth = Math.max(0, ...lines.map(({ text, option }) => (option ? textWidth(text) : 0)));
  const optionX = Math.round((SCREEN.width - optionWidth) / 2);
  lines.forEach(({ text, colour, sides, option }, i) => {
    const y = top + 10 + i * LINE;
    if (option) {
      clicks.add({ left: left + 4, top: y - 2, width: width - 8, height: LINE }, { type: 'choose', choice: option.index });
      if (option.isChosen) drawText(context, '>', optionX - 10, y, UI.amber);
      drawText(context, text, optionX, y, colour);
      return;
    }
    const x = Math.round((SCREEN.width - textWidth(text)) / 2);
    drawHints(context, clicks, text, x, y, colour);
    sides?.forEach((key, side) => {
      const half = Math.ceil(textWidth(text) / 2) + 4;
      clicks.add({ left: x - 4 + side * half, top: y - 2, width: half, height: LINE }, { type: 'press', key });
    });
  });
}
