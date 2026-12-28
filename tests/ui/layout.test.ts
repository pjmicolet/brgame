import { describe, expect, it } from 'vitest';
import { HINT_Y, mapLayout, PAGE, ROW, SCREEN, tableRows, tableTop, TEXT_PANEL, VIEW_HEIGHT, WINDOW } from '../../src/ui/screen.ts';
import { keysFor } from '../../src/ui/controls.ts';
import { textWidth } from '../../src/ui/glyphs.ts';
import { LINE, TEXT_LINES, TEXT_WIDTH, textLines } from '../../src/ui/style.ts';

/** Rows of a line of text, tails included. */
const TALL = 9;
const COMPANIONS = [0, 1, 2];

describe('the frame', () => {
  it('keeps the same edges on every screen', () => {
    for (const companions of COMPANIONS) {
      const { picture, panel } = mapLayout(companions);
      for (const { left, width } of [picture, panel, TEXT_PANEL, PAGE]) {
        expect({ left, width }).toEqual({ left: WINDOW.left, width: WINDOW.width });
      }
      expect(picture.top).toBe(WINDOW.top);
      for (const { top, height } of [panel, TEXT_PANEL, PAGE]) expect(top + height).toBe(SCREEN.height - WINDOW.top);
      expect(panel.top - (picture.top + picture.height)).toBe(TEXT_PANEL.top - (WINDOW.top + WINDOW.height));
    }
  });

  it('has the world view reach down to the panel', () => {
    const { picture } = mapLayout(0);
    expect(VIEW_HEIGHT).toBe(picture.top + picture.height);
  });

  it('has room for the text, a group of up to three and the keys', () => {
    for (const companions of COMPANIONS) {
      // In a fight everyone shares the same headings, and otherwise companions have their own.
      const tables = [{ rows: tableRows(companions), lines: textLines(companions) }, { rows: 1 + companions, lines: TEXT_LINES }];
      for (const { rows, lines } of tables) {
        const top = tableTop(rows);
        expect(top).toBeGreaterThanOrEqual(TEXT_PANEL.top + 3 + (lines - 1) * LINE + TALL);
        expect(top + rows * ROW + TALL).toBeLessThanOrEqual(HINT_Y);
      }
      expect(tableTop(tableRows(companions))).toBeGreaterThan(mapLayout(companions).panel.top);
    }
    expect(HINT_Y + TALL).toBeLessThanOrEqual(TEXT_PANEL.top + TEXT_PANEL.height);
  });

  it('has room for all the keys of the map, and the note at the end', () => {
    for (const hasGoals of [false, true]) {
      // As in `drawKeys`. Each letter is drawn with a pixel after it.
      const width = keysFor(hasGoals).reduce((sum, [key, use]) => sum + textWidth(key) + 4 + textWidth(use) + 5, 0);
      expect(width + textWidth('V') + 4 + 7).toBeLessThanOrEqual(TEXT_WIDTH);
    }
  });
});
