import { describe, expect, it } from 'vitest';
import { HINT_Y, mapLayout, PAGE, ROW, SCREEN, tableTop, TEXT_PANEL, VIEW_HEIGHT, WINDOW } from '../../src/ui/screen.ts';
import { LINE, TEXT_LINES } from '../../src/ui/style.ts';

/** Rows of a line of text, tails included. */
const TALL = 9;
const GROUPS = [1, 2, 3];

describe('the frame', () => {
  it('keeps the same edges on every screen', () => {
    for (const people of GROUPS) {
      const { picture, panel } = mapLayout(people);
      for (const { left, width } of [picture, panel, TEXT_PANEL, PAGE]) {
        expect({ left, width }).toEqual({ left: WINDOW.left, width: WINDOW.width });
      }
      expect(picture.top).toBe(WINDOW.top);
      for (const { top, height } of [panel, TEXT_PANEL, PAGE]) expect(top + height).toBe(SCREEN.height - WINDOW.top);
      expect(panel.top - (picture.top + picture.height)).toBe(TEXT_PANEL.top - (WINDOW.top + WINDOW.height));
    }
  });

  it('has the world view reach down to the panel', () => {
    const { picture } = mapLayout(1);
    expect(VIEW_HEIGHT).toBe(picture.top + picture.height);
  });

  it('has room for the text, a group of up to three and the keys', () => {
    for (const people of GROUPS) {
      const top = tableTop(people);
      expect(top).toBeGreaterThanOrEqual(TEXT_PANEL.top + 3 + (TEXT_LINES - 1) * LINE + TALL);
      expect(top).toBeGreaterThan(mapLayout(people).panel.top);
      expect(top + people * ROW + TALL).toBeLessThanOrEqual(HINT_Y);
    }
    expect(HINT_Y + TALL).toBeLessThanOrEqual(TEXT_PANEL.top + TEXT_PANEL.height);
  });
});
