import type { Clicks } from './clicks.ts';
import { drawText } from './font.ts';
import { drawBox } from './frame.ts';
import { textWidth, wrapText } from './glyphs.ts';
import { drawHints } from './hints.ts';
import { SCREEN } from './screen.ts';
import { LINE, UI } from './style.ts';

type Context = CanvasRenderingContext2D;

export const LONGEST_COMMENT = 80;
const BOX = { left: 20, top: 74, width: 216, height: 78 } as const;

/** Asks for a few words about the moment being flagged, over whatever is on screen. */
export function drawFlagBox(context: Context, clicks: Clicks, comment: string, blink: boolean): void {
  const left = BOX.left + 10;
  clicks.clear();
  drawBox(context, BOX);
  let y = BOX.top + 9;
  drawText(context, 'Flag this moment', left, y, UI.amber);
  drawText(context, 'What about it? You can leave this empty.', left, y + LINE, UI.grey);
  y += LINE * 2 + 2;
  // A space at the end would be lost, and the cursor would seem stuck.
  const lines = wrapText(comment, BOX.width - 24);
  lines.forEach((line, i) => drawText(context, line, left, y + i * LINE, UI.white));
  const last = lines.length - 1;
  const end = left + textWidth(lines[last] ?? '') + (comment.endsWith(' ') ? textWidth(' ') : 0);
  context.fillStyle = UI.white;
  if (blink) context.fillRect(end, y + Math.max(0, last) * LINE + 7, 4, 1);
  drawHints(context, clicks, 'Enter: keep   Esc: forget it', left, BOX.top + BOX.height - 14, UI.grey);
}

/** A short line over everything else, for a moment. */
export function drawToast(context: Context, text: string): void {
  const width = textWidth(text) + 20;
  const left = Math.round((SCREEN.width - width) / 2);
  drawBox(context, { left, top: 116, width, height: 21 });
  drawText(context, text, left + 10, 123, UI.amber);
}
