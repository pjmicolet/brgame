import { neighbours, SIZE, toPosition } from './grid.ts';
import type { Position } from './types.ts';

/** A set of tiles, with a 1 at the index of each tile in it. */
export type TileMask = Uint8Array;

export function maskOf(tiles: readonly number[]): TileMask {
  const mask = new Uint8Array(SIZE * SIZE);
  for (const tile of tiles) mask[tile] = 1;
  return mask;
}

/** Take everything that can be walked to from `start` out of `mask`, and return it. */
export function takeRegion(start: number, mask: TileMask): number[] {
  const region = [start];
  mask[start] = 0;
  // The loop also visits the tiles added during it, so it covers the whole region.
  for (const tile of region) {
    for (const next of neighbours(tile)) {
      if (mask[next] === 0) continue;
      mask[next] = 0;
      region.push(next);
    }
  }
  return region;
}

/** Of regions of the same size, the one that comes first in `tiles`. */
export function largestRegion(tiles: readonly number[]): number[] {
  const left = maskOf(tiles);
  let largest: number[] = [];
  for (const tile of tiles) {
    if (left[tile] === 0) continue;
    const region = takeRegion(tile, left);
    if (region.length > largest.length) largest = region;
  }
  return largest;
}

export const isOnePiece = (tiles: readonly number[]): boolean => largestRegion(tiles).length === tiles.length;

export function middleOf(tiles: readonly number[]): Position {
  const positions = tiles.map(toPosition);
  const mean = (values: number[]) => Math.round(values.reduce((sum, value) => sum + value, 0) / values.length);
  return { x: mean(positions.map(({ x }) => x)), y: mean(positions.map(({ y }) => y)) };
}
