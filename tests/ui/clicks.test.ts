import { describe, expect, it } from 'vitest';
import { Clicks, pressOf, splitHints } from '../../src/ui/clicks.ts';

const keysIn = (line: string) => splitHints(line).flatMap(({ text, key }) => (key ? [[key, text]] : []));

describe('key hints', () => {
  it('can be clicked wherever they name a key', () => {
    expect(keysIn('Enter: go on   Esc: skip')).toEqual([['Enter', 'Enter: go on'], ['Esc', 'Esc: skip']]);
    expect(keysIn('Enter to sleep, Esc to stay up')).toEqual([
      ['Enter', 'Enter to sleep'],
      ['Esc', 'Esc to stay up'],
    ]);
    expect(keysIn('Left, right: turn   Esc: stop looking').map(([key]) => key)).toEqual(['Left', 'Right', 'Esc']);
    expect(keysIn('Enter edit   Backspace remove   Shift jump   M close').map(([key]) => key)).toEqual([
      'Enter',
      'Backspace',
      'M',
    ]);
  });

  it('are not found in ordinary text, and nothing of the line is lost', () => {
    for (const line of ['Your collar will kill you.', 'Entering D4, a danger zone.', 'Bread x2', 'Dawn comes, and', '']) {
      expect(keysIn(line)).toEqual([]);
      expect(splitHints(line).map(({ text }) => text).join('')).toBe(line);
    }
  });

  it('stand for the same press as the key', () => {
    expect(pressOf('Esc')).toMatchObject({ code: 'Escape', key: 'Escape', repeat: false });
    expect(pressOf('M')).toMatchObject({ code: 'KeyM', key: 'M' });
  });
});

describe('places to click', () => {
  it('lie on top of earlier ones, until something covers them all', () => {
    const clicks = new Clicks();
    clicks.add({ left: 0, top: 0, width: 100, height: 100 }, { type: 'press', key: 'Enter' });
    clicks.add({ left: 10, top: 10, width: 5, height: 5 }, { type: 'press', key: 'Esc' });
    expect(clicks.at({ x: 10, y: 14 })).toEqual({ type: 'press', key: 'Esc' });
    expect(clicks.at({ x: 15, y: 14 })).toEqual({ type: 'press', key: 'Enter' });
    expect(clicks.at({ x: 100, y: 0 })).toBeNull();
    clicks.clear();
    expect(clicks.at({ x: 10, y: 14 })).toBeNull();
  });
});
