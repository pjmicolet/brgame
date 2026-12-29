import { assert } from './assert.ts';
import { CONFIG } from './config.ts';
import { SIZE, tilesWhere, toPosition } from './grid.ts';
import { isWalkable, terrainAt } from './map.ts';
import type { Direction, IslandMap, Position } from './types.ts';
import { quadrantOfTile } from './zones.ts';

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

const tileAt = ({ x, y }: Position): number => y * SIZE + x;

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

/**
 * Every tile that can be walked to, nearest first, and how to get there. It searches outwards only as
 * far as it is asked about, so `size` is the most expensive question.
 *
 * Tiles go by index: 0 is the start, and later ones are never nearer. An index must be below `size`.
 */
export class Reach {
  private readonly quadrants: Int8Array;
  private readonly isClosed = new Uint8Array(CONFIG.map.quadrants ** 2);
  private readonly maxSteps: number;
  private readonly order: number[];
  private readonly distances = [0];
  /** One more than the tile before this one on the way from the start. Zero if not reached yet. */
  private readonly previous = new Uint16Array(SIZE * SIZE);
  /** How many tiles of `order` have had their neighbours added. */
  private expanded = 0;

  constructor(map: IslandMap, from: Position, closed: readonly Position[], maxSteps: number) {
    const start = tileAt(from);
    this.quadrants = walkableQuadrants(map);
    for (const { x, y } of closed) this.isClosed[y * CONFIG.map.quadrants + x] = 1;
    this.maxSteps = maxSteps;
    this.order = [start];
    this.previous[start] = start + 1;
  }

  get size(): number {
    while (this.expandNext());
    return this.order.length;
  }

  /** Whether `index` is below `size`, without searching any further than that. */
  has(index: number): boolean {
    while (this.order.length <= index) if (!this.expandNext()) return false;
    return true;
  }

  tile(index: number): Position {
    return toPosition(this.tileOf(index));
  }

  steps(index: number): number {
    this.tileOf(index);
    return this.distances[index] as number;
  }

  includes(position: Position): boolean {
    const tile = tileAt(position);
    while (this.previous[tile] === 0) if (!this.expandNext()) return false;
    return true;
  }

  /** The route to a tile, one letter per step. See `directionOf`. */
  routeTo(index: number): string {
    let route = '';
    let tile = this.tileOf(index);
    while (tile !== this.order[0]) {
      const before = (this.previous[tile] as number) - 1;
      route = letterBetween(before, tile) + route;
      tile = before;
    }
    return route;
  }

  private tileOf(index: number): number {
    assert(this.has(index), 'No such tile in reach');
    return this.order[index] as number;
  }

  /** Add the neighbours of the next tile, or return false if the search is complete. */
  private expandNext(): boolean {
    if (this.expanded === this.order.length) return false;
    const tile = this.order[this.expanded] as number;
    const distance = (this.distances[this.expanded] as number) + 1;
    if (distance > this.maxSteps) return false;
    this.expanded++;
    if (tile >= SIZE) this.visit(tile - SIZE, tile, distance);
    if (tile % SIZE < SIZE - 1) this.visit(tile + 1, tile, distance);
    if (tile < SIZE * (SIZE - 1)) this.visit(tile + SIZE, tile, distance);
    if (tile % SIZE > 0) this.visit(tile - 1, tile, distance);
    return true;
  }

  private visit(next: number, tile: number, distance: number): void {
    const quadrant = this.quadrants[next] as number;
    if (this.previous[next] !== 0 || quadrant < 0 || this.isClosed[quadrant] === 1) return;
    this.previous[next] = tile + 1;
    this.order.push(next);
    this.distances.push(distance);
  }
}

/** Explore from a tile, never entering a quadrant in `closed`, up to `maxSteps` away. */
export const explore = (map: IslandMap, from: Position, closed: readonly Position[], maxSteps: number): Reach =>
  new Reach(map, from, closed, maxSteps);

/** The nearest tile that passes, as an index, or -1. */
export function nearest(reach: Reach, test: (tile: Position) => boolean): number {
  for (let i = 0; reach.has(i); i++) if (test(reach.tile(i))) return i;
  return -1;
}
