import type { Way } from './doors.ts';
import { textWidth } from './glyphs.ts';
import { LEFT, LINE, RIGHT } from './style.ts';

/** Room for the arrow in front of a choice. */
export const INDENT = 10;
const APART = 4;

export interface PlacedName {
  x: number;
  /** Relative to the first line of the panel. */
  y: number;
  width: number;
}

/** The names of the doors side by side, on as few lines as they take, in the order they have in the picture. */
export function layoutWays(ways: readonly Pick<Way, 'name'>[]): PlacedName[] {
  let [x, row] = [LEFT as number, 0];
  return ways.map(({ name }) => {
    const width = INDENT + textWidth(name);
    if (x > LEFT && x + width > RIGHT) [x, row] = [LEFT, row + 1];
    const place = { x, y: row * LINE, width };
    x += width + APART;
    return place;
  });
}

export const rowsOf = (places: readonly PlacedName[]): number => Math.max(0, ...places.map(({ y }) => y / LINE + 1));
