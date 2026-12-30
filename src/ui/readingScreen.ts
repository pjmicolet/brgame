import type { Clicks } from './clicks.ts';
import { drawText } from './font.ts';
import { textWidth } from './glyphs.ts';
import { drawBox } from './frame.ts';
import { drawHints, WHOLE_SCREEN } from './hints.ts';
import { headingOf, PAGE_MARGIN, PAGE_WIDTH, pageLines, type ReadingMenu } from './reading.ts';
import { SCREEN } from './screen.ts';
import { LINE, PAPER } from './style.ts';

/** A sheet of paper over whatever is on screen. A click anywhere closes it. */
export function drawReading(context: CanvasRenderingContext2D, clicks: Clicks, { reading }: ReadingMenu): void {
  const lines = pageLines(reading);
  // Heading, rule, text and the key to close it.
  const height = (lines.length + 3) * LINE + 16;
  const left = Math.round((SCREEN.width - PAGE_WIDTH) / 2);
  const top = Math.round((SCREEN.height - height) / 2) - 12;
  clicks.clear();
  clicks.add(WHOLE_SCREEN, { type: 'press', key: 'Enter' });
  drawBox(context, { left, top, width: PAGE_WIDTH, height });
  context.fillStyle = PAPER.sheet;
  context.fillRect(left + 4, top + 4, PAGE_WIDTH - 8, height - 8);

  const x = left + PAGE_MARGIN;
  let y = top + 11;
  drawText(context, headingOf(reading), x, y, PAPER.heading);
  context.fillStyle = PAPER.rule;
  context.fillRect(x, y + LINE, PAGE_WIDTH - PAGE_MARGIN * 2, 1);
  y += LINE + 6;
  for (const line of lines) {
    drawText(context, line, x, y, PAPER.ink);
    y += LINE;
  }
  const hint = 'Enter: close';
  drawHints(context, clicks, hint, left + PAGE_WIDTH - PAGE_MARGIN - textWidth(hint), y + 5, PAPER.heading);
}
