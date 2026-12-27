import { drawBox, LINE, UI } from './box.ts';
import type { Clicks } from './clicks.ts';
import { drawText } from './font.ts';
import { textWidth, wrapText } from './glyphs.ts';
import { drawHints } from './hints.ts';
import { SCREEN } from './screen.ts';

type Context = CanvasRenderingContext2D;

export const LONGEST_COMMENT = 80;
const BOX = { x: 20, y: 74, width: 216, height: 76 } as const;

/** Asks for a few words about the moment being flagged, over whatever is on screen. */
export function drawFlagBox(context: Context, clicks: Clicks, comment: string, blink: boolean): void {
  const left = BOX.x + 10;
  clicks.clear();
  drawBox(context, BOX.x, BOX.y, BOX.width, BOX.height);
  let y = BOX.y + 9;
  drawText(context, 'Flag this moment', left, y, UI.amber);
  drawText(context, 'What about it? You can leave this empty.', left, y + LINE, UI.grey);
  y += LINE * 2 + 2;
  // A space at the end would be lost, and the cursor would seem stuck.
  const lines = wrapText(comment, BOX.width - 24);
  lines.forEach((line, i) => drawText(context, line, left, y + i * LINE, UI.white));
  const last = lines.length - 1;
  const end = left + textWidth(lines[last] ?? '') + (comment.endsWith(' ') ? textWidth(' ') : 0);
  context.fillStyle = blink ? UI.white : UI.black;
  context.fillRect(end, y + Math.max(0, last) * LINE + 7, 4, 1);
  drawHints(context, clicks, 'Enter: keep   Esc: forget it', left, BOX.y + BOX.height - 14, UI.grey);
}

/** A short line over everything else, for a moment. */
export function drawToast(context: Context, text: string): void {
  const width = textWidth(text) + 12;
  const left = Math.round((SCREEN.width - width) / 2);
  context.fillStyle = UI.amber;
  context.fillRect(left - 1, 119, width + 2, 15);
  context.fillStyle = UI.black;
  context.fillRect(left, 120, width, 13);
  drawText(context, text, left + 6, 123, UI.amber);
}
