import { createAmmunition } from './ammunition.ts';
import { CONFIG } from './config.ts';
import { neighbours, SIZE, tilesWhere, toPosition } from './grid.ts';
import { createItem, drawWeighted } from './items.ts';
import { stockLargePlace } from './large-loot.ts';
import { largeKinds, largeRng } from './large-places.ts';
import { distance, isWalkable, quadrantAt, TERRAIN_CODES } from './map.ts';
import { between, createRng, nextFloat, nextInt, RNG_STREAM, shuffle, type Rng } from './rng.ts';
import type { IslandMap, Item, LargeKind, Position, Site, SiteKind, Terrain } from './types.ts';
import { escapeCheck, quadrantOfTile } from './zones.ts';

export interface Island {
  map: IslandMap;
  sites: Site[];
  /** Where everyone starts: the base. */
  start: Position;
}

/*
 * Only basic arithmetic is used on floats, because functions such as Math.sin may differ between
 * JavaScript engines.
 */

function isInBorder(tile: number): boolean {
  const { x, y } = toPosition(tile);
  const { seaBorder } = CONFIG.map;
  return Math.min(x, y, SIZE - 1 - x, SIZE - 1 - y) < seaBorder;
}

export function generateIsland(seed: number): Island {
  const rng = createRng(seed, RNG_STREAM.map);
  const terrain = generateTerrain(rng);

  const rows = Array.from({ length: SIZE }, (_, y) =>
    terrain
      .slice(y * SIZE, (y + 1) * SIZE)
      .map((kind) => TERRAIN_CODES[kind])
      .join(''),
  );
  const map: IslandMap = { width: SIZE, height: SIZE, rows };

  const walkable = tilesWhere((tile) => isWalkable(terrain[tile] as Terrain));
  shuffle(rng, walkable);
  const base = placeBase(rng, terrain, walkable);
  const sites = placeSites(rng, walkable, base);
  const largePlaces = placeLargePlaces(seed, walkable, sites, base);
  const stocked = hideAmmunition(seed, hideBandages(seed, hideRadars(seed, sites, base), base), base);
  return { map, sites: [...stocked, ...largePlaces], start: base };
}

/**
 * Pick a random tile inland for the base. Its quadrant closes for good on day 2, so everyone must
 * be able to walk out of it on day 1, and the rest of the island must hold together without it.
 */
function placeBase(rng: Rng, terrain: readonly Terrain[], shuffledTiles: readonly number[]): Position {
  const seaTiles = new Map<number, number>();
  for (const tile of tilesWhere((tile) => terrain[tile] === 'sea')) {
    seaTiles.set(quadrantOfTile(tile), (seaTiles.get(quadrantOfTile(tile)) ?? 0) + 1);
  }
  const quadrants = [...new Set(shuffledTiles.map(quadrantOfTile))].sort((a, b) => a - b);
  shuffle(rng, quadrants);
  // Sorting is stable, so quadrants with equally little sea stay in random order.
  quadrants.sort((a, b) => (seaTiles.get(a) ?? 0) - (seaTiles.get(b) ?? 0));

  const canEscape = escapeCheck(shuffledTiles, new Set());
  const chosen = quadrants.find((quadrant) => {
    const rest = shuffledTiles.filter((tile) => quadrantOfTile(tile) !== quadrant);
    return canEscape(new Set([quadrant])) && largestRegion(rest).length === rest.length;
  });
  const tile = shuffledTiles.find((tile) => quadrantOfTile(tile) === chosen);
  if (tile === undefined) throw new Error('No quadrant is suitable for the base');
  return toPosition(tile);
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
  const land = maskOf(largestRegion(candidates));
  fillLakes(land);

  const terrain = new Array<Terrain>(SIZE * SIZE).fill('sea');
  const landByHeight = byHeight.filter((tile) => land[tile] === 1);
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
    if (neighbours(tile).some((next) => land[next] === 0)) terrain[tile] = 'beach';
  }

  // Mountains can cut off pockets of land. Close them, so all walkable land stays connected.
  const walkable = tilesWhere((tile) => isWalkable(terrain[tile] as Terrain));
  const reachable = maskOf(largestRegion(walkable));
  for (const tile of walkable) if (reachable[tile] === 0) terrain[tile] = 'mountain';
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

/** A set of tiles, with a 1 at the index of each tile in it. */
type TileMask = Uint8Array;

function maskOf(tiles: readonly number[]): TileMask {
  const mask = new Uint8Array(SIZE * SIZE);
  for (const tile of tiles) mask[tile] = 1;
  return mask;
}

/** Take everything that can be walked to from `start` out of `mask`, and return it. */
function takeRegion(start: number, mask: TileMask): number[] {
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
function largestRegion(tiles: readonly number[]): number[] {
  const left = maskOf(tiles);
  let largest: number[] = [];
  for (const tile of tiles) {
    if (left[tile] === 0) continue;
    const region = takeRegion(tile, left);
    if (region.length > largest.length) largest = region;
  }
  return largest;
}

/** Turn water that is cut off from the open sea into land. */
function fillLakes(land: TileMask): void {
  const water = land.map((isLand) => 1 - isLand);
  takeRegion(0, water);
  for (const lake of tilesWhere((tile) => water[tile] === 1)) land[lake] = 1;
}

/** Place every site, taking tiles in the given random order and keeping sites apart. */
function placeSites(rng: Rng, shuffledTiles: readonly number[], base: Position): Site[] {
  const { counts, spacing } = CONFIG.sites;
  const kinds = (['lot', 'cache', 'food'] as const).flatMap((kind) =>
    new Array<StockedKind>(counts[kind]).fill(kind),
  );

  const free = shuffledTiles.map(toPosition).filter((tile) => distance(tile, base) >= spacing);
  const placed: Position[] = [];
  // Relax the spacing if the island is too small to honour it.
  for (let gap = spacing; gap > 0 && placed.length < kinds.length; gap--) {
    for (const position of free) {
      if (placed.length === kinds.length) break;
      if (placed.every((other) => distance(position, other) >= gap)) placed.push(position);
    }
  }
  if (placed.length < kinds.length) throw new Error('Not enough land to place every site');

  const sites = kinds.map((kind, id): Site => ({
    id,
    kind,
    position: placed[id] as Position,
    items: stock(rng, kind),
  }));
  // What the base holds is left to milestone 4.
  return [...sites, { id: sites.length, kind: 'base', position: base, items: [] }];
}

function placeLargePlaces(seed: number, tiles: readonly number[], sites: readonly Site[], base: Position): Site[] {
  const place = (placed: Site[], kind: LargeKind) => [...placed, placeLargePlace(seed, kind, tiles, [...sites, ...placed], base)];
  return largeKinds().reduce(place, []);
}

/** Each has random numbers of its own and they come last, so that they leave the rest of the island as it is. */
function placeLargePlace(seed: number, kind: LargeKind, tiles: readonly number[], sites: readonly Site[], base: Position): Site {
  const rng = largeRng(seed, RNG_STREAM.largeSite, kind);
  const free = tiles.map(toPosition).filter((tile) => !isSameQuadrant(tile, base));
  shuffle(rng, free);
  // As for the others, the spacing gives way if the island is too full.
  for (let gap = CONFIG.sites.spacing; gap > 0; gap--) {
    const position = free.find((tile) => sites.every((site) => distance(tile, site.position) >= gap));
    if (position) return { id: sites.length, kind, position, ...stockLargePlace(seed, kind) };
  }
  throw new Error(`No room for the ${kind}`);
}

/**
 * Add radars to random lots and caches, one each, with random numbers of their own. None are in the
 * quadrant of the base, which closes too soon. They come last, so that all else lies where it did.
 */
function hideRadars(seed: number, sites: readonly Site[], base: Position): Site[] {
  const rng = createRng(seed, RNG_STREAM.radars);
  const suitable = sites.filter((site) => canHoldRadar(site) && !isSameQuadrant(site.position, base));
  return addToSome(rng, sites, suitable, CONFIG.sites.radars, () => createItem('radar'));
}

/** Add bandages to random lots. Comes after the radars, so that those lie where they always did. */
function hideBandages(seed: number, sites: readonly Site[], base: Position): Site[] {
  const rng = createRng(seed, RNG_STREAM.bandages);
  const suitable = sites.filter((site) => site.kind === 'lot' && hasRoom(site) && !isSameQuadrant(site.position, base));
  return addToSome(rng, sites, suitable, CONFIG.sites.bandages, () => createItem('bandages'));
}

/** Comes after the bandages, for the same reason. */
function hideAmmunition(seed: number, sites: readonly Site[], base: Position): Site[] {
  const rng = createRng(seed, RNG_STREAM.ammunition);
  const { rounds, ...counts } = CONFIG.sites.ammunition;
  const hideIn = (kind: 'cache' | 'lot', all: readonly Site[]): Site[] => {
    const suitable = all.filter((site) => site.kind === kind && hasRoom(site) && !isSameQuadrant(site.position, base));
    const count = between(rng, counts[kind].min, counts[kind].max);
    return addToSome(rng, all, suitable, count, () => createAmmunition(between(rng, rounds.min, rounds.max)));
  };
  return hideIn('lot', hideIn('cache', sites));
}

/** `create` may draw on `rng`. */
function addToSome(rng: Rng, sites: readonly Site[], suitable: Site[], count: number, create: () => Item): Site[] {
  shuffle(rng, suitable);
  const chosen = suitable.slice(0, count);
  return sites.map((site) => (chosen.includes(site) ? { ...site, items: [...site.items, create()] } : site));
}

/** A full lot may have nothing left to keep it in. */
const hasRoom = ({ items }: Site): boolean => items.length < CONFIG.sites.lotItems.max;

export const canHoldRadar = (site: Site): boolean =>
  (site.kind === 'lot' || site.kind === 'cache') && hasRoom(site);

function isSameQuadrant(a: Position, b: Position): boolean {
  const [one, other] = [quadrantAt(a), quadrantAt(b)];
  return one.x === other.x && one.y === other.y;
}

type StockedKind = Exclude<SiteKind, 'base' | LargeKind>;

/** What someone finds in a site that was never touched. */
export function stock(rng: Rng, kind: StockedKind): Item[] {
  const { lotItems, lotFoodPercent, cacheItems, foodItems } = CONFIG.sites;
  const range = { lot: lotItems, cache: cacheItems, food: foodItems }[kind];
  const count = range.min + nextInt(rng, range.max - range.min + 1);
  return Array.from({ length: count }, (): Item => {
    if (kind === 'food') return createItem('fruit');
    if (kind === 'cache') return createItem(drawWeighted(rng, CONFIG.items.cache));
    const isFood = nextInt(rng, 100) < lotFoodPercent;
    return createItem(isFood ? 'tinned-food' : drawWeighted(rng, CONFIG.items.lot));
  });
}
