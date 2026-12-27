import { CONFIG } from './config.ts';
import { isWalkable, TERRAIN_CODES } from './map.ts';
import { createRng, nextFloat, nextInt, RNG_STREAM, shuffle, type Rng } from './rng.ts';
import type { IslandMap, Item, Position, Site, SiteKind, Terrain } from './types.ts';

export interface Island {
  map: IslandMap;
  sites: Site[];
  /** Where the player starts: a random walkable tile with no site on it. */
  start: Position;
}

const SIZE = CONFIG.map.quadrants * CONFIG.map.quadrantTiles;

/*
 * Tiles are handled here as indexes into flat row-major arrays. Only basic arithmetic is used on
 * floats, because functions such as Math.sin may differ between JavaScript engines.
 */

export const toPosition = (tile: number): Position => ({ x: tile % SIZE, y: Math.floor(tile / SIZE) });

function isInBorder(tile: number): boolean {
  const { x, y } = toPosition(tile);
  const { seaBorder } = CONFIG.map;
  return Math.min(x, y, SIZE - 1 - x, SIZE - 1 - y) < seaBorder;
}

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

export function generateIsland(seed: number): Island {
  const rng = createRng(seed, RNG_STREAM.map);
  const terrain = generateTerrain(rng);

  const walkable = tilesWhere((tile) => isWalkable(terrain[tile] as Terrain));
  shuffle(rng, walkable);
  const sites = placeSites(rng, walkable);
  const siteTiles = new Set(sites.map(({ position }) => position.y * SIZE + position.x));
  const start = walkable.find((tile) => !siteTiles.has(tile));
  if (start === undefined) throw new Error(`No free tile to start on for seed ${seed}`);

  const rows = Array.from({ length: SIZE }, (_, y) =>
    terrain
      .slice(y * SIZE, (y + 1) * SIZE)
      .map((name) => TERRAIN_CODES[name])
      .join(''),
  );
  return { map: { width: SIZE, height: SIZE, rows }, sites, start: toPosition(start) };
}

function generateTerrain(rng: Rng): Terrain[] {
  const { landShare, mountainShare, hillShare, forestShare } = CONFIG.map;
  const height = heightField(rng);
  const moisture = noiseField(rng);

  // Thresholds are ranks rather than fixed heights, so every seed gets a similar amount of land.
  const byHeight = tilesWhere((tile) => !isInBorder(tile)).sort(
    (a, b) => (height[b] as number) - (height[a] as number) || a - b,
  );
  const candidates = byHeight.slice(0, Math.round(SIZE * SIZE * landShare));
  const land = largestRegion(new Set(candidates));
  fillLakes(land);

  const terrain = new Array<Terrain>(SIZE * SIZE).fill('sea');
  const landByHeight = byHeight.filter((tile) => land.has(tile));
  const landByMoisture = [...landByHeight].sort(
    (a, b) => (moisture[b] as number) - (moisture[a] as number) || a - b,
  );
  const mountains = Math.round(landByHeight.length * mountainShare);
  const hills = Math.round(landByHeight.length * hillShare);
  const forests = Math.round(landByHeight.length * forestShare);

  for (const tile of landByHeight) terrain[tile] = 'field';
  for (const tile of landByMoisture.slice(0, forests)) terrain[tile] = 'forest';
  for (const tile of landByHeight.slice(0, mountains + hills)) terrain[tile] = 'hill';
  for (const tile of landByHeight.slice(0, mountains)) terrain[tile] = 'mountain';
  for (const tile of landByHeight) {
    if (neighbours(tile).some((next) => !land.has(next))) terrain[tile] = 'beach';
  }

  // Mountains can cut off pockets of land. Close them, so all walkable land stays connected.
  const walkable = new Set(tilesWhere((tile) => isWalkable(terrain[tile] as Terrain)));
  const reachable = largestRegion(walkable);
  for (const tile of walkable) if (!reachable.has(tile)) terrain[tile] = 'mountain';
  return terrain;
}

/** Noise that falls away from the middle of the map, so land forms an island. */
function heightField(rng: Rng): number[] {
  const middle = (SIZE - 1) / 2;
  return noiseField(rng).map((noise, tile) => {
    const { x, y } = toPosition(tile);
    const dx = (x - middle) / middle;
    const dy = (y - middle) / middle;
    return noise - CONFIG.map.centrePull * (dx * dx + dy * dy);
  });
}

/** Smooth noise: layers of interpolated random lattices, each half the strength of the last. */
function noiseField(rng: Rng): number[] {
  const field = new Array<number>(SIZE * SIZE).fill(0);
  let strength = 1;
  for (const scale of CONFIG.map.noiseScales) {
    const side = Math.ceil(SIZE / scale) + 1;
    const lattice = Array.from({ length: side * side }, () => nextFloat(rng));
    const at = (column: number, row: number) => lattice[row * side + column] as number;
    for (let tile = 0; tile < field.length; tile++) {
      const { x, y } = toPosition(tile);
      const column = Math.floor(x / scale);
      const row = Math.floor(y / scale);
      const across = smooth(x / scale - column);
      const down = smooth(y / scale - row);
      const top = mix(at(column, row), at(column + 1, row), across);
      const bottom = mix(at(column, row + 1), at(column + 1, row + 1), across);
      field[tile] = (field[tile] as number) + strength * mix(top, bottom, down);
    }
    strength /= 2;
  }
  return field;
}

const smooth = (t: number): number => t * t * (3 - 2 * t);
const mix = (a: number, b: number, t: number): number => a + (b - a) * t;

export function tilesWhere(test: (tile: number) => boolean): number[] {
  const tiles: number[] = [];
  for (let tile = 0; tile < SIZE * SIZE; tile++) if (test(tile)) tiles.push(tile);
  return tiles;
}

/** Everything in `tiles` that can be walked to from `start`. */
function regionFrom(start: number, tiles: ReadonlySet<number>): Set<number> {
  const region = new Set([start]);
  // Sets iterate over entries added during the loop, so this visits the whole region.
  for (const tile of region) {
    for (const next of neighbours(tile)) if (tiles.has(next)) region.add(next);
  }
  return region;
}

function largestRegion(tiles: ReadonlySet<number>): Set<number> {
  let largest = new Set<number>();
  const seen = new Set<number>();
  for (const tile of tiles) {
    if (seen.has(tile)) continue;
    const region = regionFrom(tile, tiles);
    for (const member of region) seen.add(member);
    if (region.size > largest.size) largest = region;
  }
  return largest;
}

/** Turn water that is cut off from the open sea into land. */
function fillLakes(land: Set<number>): void {
  const water = new Set(tilesWhere((tile) => !land.has(tile)));
  const openSea = regionFrom(0, water);
  for (const tile of water) if (!openSea.has(tile)) land.add(tile);
}

/** Place every site, taking tiles in the given random order and keeping sites apart. */
function placeSites(rng: Rng, shuffledTiles: readonly number[]): Site[] {
  const { counts, spacing } = CONFIG.sites;
  const kinds = (['lot', 'cache', 'food'] as const).flatMap((kind) =>
    new Array<SiteKind>(counts[kind]).fill(kind),
  );

  const placed: Position[] = [];
  // Relax the spacing if the island is too small to honour it.
  for (let gap = spacing; gap > 0 && placed.length < kinds.length; gap--) {
    for (const tile of shuffledTiles) {
      if (placed.length === kinds.length) break;
      const position = toPosition(tile);
      if (placed.every((other) => distance(position, other) >= gap)) placed.push(position);
    }
  }
  if (placed.length < kinds.length) throw new Error('Not enough land to place every site');

  return kinds.map((kind, id) => ({
    id,
    kind,
    position: placed[id] as Position,
    items: stock(rng, kind),
  }));
}

const distance = (a: Position, b: Position): number => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);

function stock(rng: Rng, kind: SiteKind): Item[] {
  const { lotItems, lotFoodPercent, cacheItems, foodItems } = CONFIG.sites;
  const range = { lot: lotItems, cache: cacheItems, food: foodItems }[kind];
  const count = range.min + nextInt(rng, range.max - range.min + 1);
  return Array.from({ length: count }, (): Item => {
    if (kind === 'lot') return { kind: nextInt(rng, 100) < lotFoodPercent ? 'food' : 'weapon' };
    return { kind: kind === 'cache' ? 'weapon' : 'food' };
  });
}
