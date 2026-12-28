import { CONFIG } from './config.ts';
import { SIZE, tilesWhere, toPosition } from './grid.ts';
import { isWalkable, terrainAt } from './map.ts';
import type { Direction, IslandMap, Position } from './types.ts';
import { quadrantOfTile } from './zones.ts';

/** Every tile that can be walked to, nearest first, and how to get there. */
export interface Reach {
  size: number;
  /** Tiles by index: 0 is the start, and later ones are never nearer. */
  tile: (index: number) => Position;
  steps: (index: number) => number;
  includes: (tile: Position) => boolean;
  /** The route to a tile, one letter per step. See `directionOf`. */
  routeTo: (index: number) => string;
}

const LETTERS: Readonly<Record<string, Direction>> = {
  n: 'north',
  e: 'east',
  s: 'south',
  w: 'west',
};

export const directionOf = (letter: string): Direction | undefined => LETTERS[letter];

function letterBetween(from: number, to: number): string {
  if (to === from + 1) return 'e';
  if (to === from - 1) return 'w';
  return to > from ? 's' : 'n';
}

/** Which quadrant each walkable tile is in, or -1 where nobody can walk. Worked out once per map. */
const cache = new WeakMap<IslandMap, Int8Array>();

function walkableQuadrants(map: IslandMap): Int8Array {
  const known = cache.get(map);
  if (known) return known;
  const quadrants = new Int8Array(SIZE * SIZE).fill(-1);
  for (const tile of tilesWhere((tile) => isWalkable(terrainAt(map, toPosition(tile))))) {
    quadrants[tile] = quadrantOfTile(tile);
  }
  cache.set(map, quadrants);
  return quadrants;
}

/** Explore from a tile, never entering a quadrant in `closed`, up to `maxSteps` away. */
export function explore(
  map: IslandMap,
  from: Position,
  closed: readonly Position[],
  maxSteps: number,
): Reach {
  const quadrants = walkableQuadrants(map);
  const isClosed = new Uint8Array(CONFIG.map.quadrants ** 2);
  for (const { x, y } of closed) isClosed[y * CONFIG.map.quadrants + x] = 1;

  const start = from.y * SIZE + from.x;
  const order = [start];
  const steps = [0];
  /** One more than the tile before this one on the way from the start. Zero if not reached. */
  const previous = new Uint16Array(SIZE * SIZE);
  previous[start] = start + 1;
  const visit = (next: number, tile: number, distance: number) => {
    const quadrant = quadrants[next] as number;
    if (previous[next] !== 0 || quadrant < 0 || isClosed[quadrant] === 1) return;
    previous[next] = tile + 1;
    order.push(next);
    steps.push(distance);
  };
  for (let i = 0; i < order.length; i++) {
    const tile = order[i] as number;
    const distance = (steps[i] as number) + 1;
    if (distance > maxSteps) break;
    if (tile >= SIZE) visit(tile - SIZE, tile, distance);
    if (tile % SIZE < SIZE - 1) visit(tile + 1, tile, distance);
    if (tile < SIZE * (SIZE - 1)) visit(tile + SIZE, tile, distance);
    if (tile % SIZE > 0) visit(tile - 1, tile, distance);
  }

  return {
    size: order.length,
    tile: (index) => toPosition(order[index] as number),
    steps: (index) => steps[index] as number,
    includes: ({ x, y }) => previous[y * SIZE + x] !== 0,
    routeTo: (index) => {
      let route = '';
      let tile = order[index] ?? start;
      while (tile !== start) {
        const before = (previous[tile] as number) - 1;
        route = letterBetween(before, tile) + route;
        tile = before;
      }
      return route;
    },
  };
}

/** The nearest tile that passes, as an index, or -1. */
export function nearest(reach: Reach, test: (tile: Position) => boolean): number {
  for (let i = 0; i < reach.size; i++) if (test(reach.tile(i))) return i;
  return -1;
}
