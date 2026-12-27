import { CONFIG } from './config.ts';
import type { Position } from './types.ts';

/** For work on the whole map, tiles are handled as indexes into flat row-major arrays. */

export const SIZE = CONFIG.map.quadrants * CONFIG.map.quadrantTiles;

export const toPosition = (tile: number): Position => ({
  x: tile % SIZE,
  y: Math.floor(tile / SIZE),
});

/** Tiles sharing an edge, which are the ones a contestant can walk between. */
export function neighbours(tile: number): number[] {
  const { x, y } = toPosition(tile);
  const found: number[] = [];
  if (y > 0) found.push(tile - SIZE);
  if (x < SIZE - 1) found.push(tile + 1);
  if (y < SIZE - 1) found.push(tile + SIZE);
  if (x > 0) found.push(tile - 1);
  return found;
}

export function tilesWhere(test: (tile: number) => boolean): number[] {
  const tiles: number[] = [];
  for (let tile = 0; tile < SIZE * SIZE; tile++) if (test(tile)) tiles.push(tile);
  return tiles;
}
