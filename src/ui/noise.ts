/** Repeatable variation for art only. Nothing here may affect the game. */

/** Unsigned 32-bit hash of a point. `salt` gives unrelated results for the same point. */
export function hash(x: number, y: number, salt = 0): number {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(salt, 1440670441)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h = Math.imul(h ^ (h >>> 15), 1597334677);
  return (h ^ (h >>> 16)) >>> 0;
}

/** Smooth value from 0 to 1. Features are about one unit across. */
export function noise(x: number, y: number, salt = 0): number {
  const column = Math.floor(x);
  const row = Math.floor(y);
  const across = ease(x - column);
  const down = ease(y - row);
  const at = (dx: number, dy: number) => hash(column + dx, row + dy, salt) / 0x100000000;
  const top = at(0, 0) + (at(1, 0) - at(0, 0)) * across;
  const bottom = at(0, 1) + (at(1, 1) - at(0, 1)) * across;
  return top + (bottom - top) * down;
}

const ease = (t: number): number => t * t * (3 - 2 * t);
