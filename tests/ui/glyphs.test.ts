import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { hasGlyph } from '../../src/ui/glyphs.ts';

const FOLDER = new URL('../../src/ui/', import.meta.url);

/** Everything in quotes in the source of the UI, whether or not it ends up on the screen. */
function stringsIn(source: string): string[] {
  const texts: string[] = [];
  let at = 0;

  function readString(quote: string): void {
    let text = '';
    for (at++; at < source.length && source[at] !== quote; at++) {
      if (quote === '`' && source.startsWith('${', at)) {
        at += 2;
        readCode('}');
      } else if (source.startsWith('\\u', at)) {
        text += String.fromCharCode(parseInt(source.slice(at + 2, at + 6), 16));
        at += 5;
      } else {
        if (source[at] === '\\') at++;
        text += source[at];
      }
    }
    texts.push(text);
  }

  /** Stops on the closing character, not after it. */
  function readCode(end: string | null): void {
    for (let depth = 0; at < source.length; at++) {
      const character = source[at] as string;
      if (character === end && depth === 0) return;
      if (character === '{') depth++;
      else if (character === '}') depth--;
      else if (source.startsWith('//', at)) at = source.indexOf('\n', at);
      else if (source.startsWith('/*', at)) at = source.indexOf('*/', at) + 1;
      else if ("'\"`".includes(character)) readString(character);
    }
  }

  readCode(null);
  return texts;
}

describe('the font', () => {
  it('has every character that the UI has in its text', () => {
    const missing: string[] = [];
    for (const file of readdirSync(FOLDER).filter((name) => name.endsWith('.ts'))) {
      for (const text of stringsIn(readFileSync(new URL(file, FOLDER), 'utf8'))) {
        const lacking = [...text].filter((character) => !hasGlyph(character));
        if (lacking.length > 0) missing.push(`${file}: "${lacking.join('')}" in "${text}"`);
      }
    }
    expect(missing).toEqual([]);
  });

  it('finds text of every kind, and leaves comments out', () => {
    const source = "f('it\\'s', \"#\"); // don't\n/* `no` */ g(`a ${b ? 'c' : { d: `e` }} f`);";
    expect(stringsIn(source)).toEqual(["it's", '#', 'c', 'e', 'a  f']);
  });
});
