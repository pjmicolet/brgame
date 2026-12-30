import { LINE } from './style.ts';
import { splitHints, type Click, type Clicks } from './clicks.ts';
import { drawText } from './font.ts';
import { textWidth } from './glyphs.ts';
import { SCREEN, type Box } from './screen.ts';

export const WHOLE_SCREEN: Box = { left: 0, top: 0, width: SCREEN.width, height: SCREEN.height };

/** Text that does something when clicked. Returns the x position after it. */
export function drawClickable(
  context: CanvasRenderingContext2D,
  clicks: Clicks,
  text: string,
  x: number,
  y: number,
  colour: string,
  click: Click,
): number {
  clicks.add({ left: x - 2, top: y - 2, width: textWidth(text) + 4, height: LINE }, click);
  return drawText(context, text, x, y, colour);
}

/** A line of key hints, each of which can be clicked instead. */
export function drawHints(
  context: CanvasRenderingContext2D,
  clicks: Clicks,
  line: string,
  x: number,
  y: number,
  colour: string,
): void {
  for (const { text, key } of splitHints(line)) {
    if (key) x = drawClickable(context, clicks, text, x, y, colour, { type: 'press', key });
    else x = drawText(context, text, x, y, colour);
  }
}
