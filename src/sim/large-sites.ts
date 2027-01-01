import { CONFIG } from './config.ts';
import { toPosition } from './grid.ts';
import { stockLargePlace } from './large-loot.ts';
import { isLarge, LARGE_PLACES, largeKinds, largeRng } from './large-places.ts';
import { distance, isSameQuadrant, terrainAt } from './map.ts';
import { middleOf } from './regions.ts';
import { RNG_STREAM, shuffle } from './rng.ts';
import type { IslandMap, LargeKind, Position, Site } from './types.ts';

/** One of each large place, none in the quadrant of the base or within sight of it. */
export function placeLargePlaces(seed: number, map: IslandMap, tiles: readonly number[], sites: readonly Site[], base: Position): Site[] {
  const middle = middleOf(tiles);
  const free = tiles.map(toPosition).filter((tile) => !isSameQuadrant(tile, base));
  const place = (placed: Site[], kind: LargeKind) => [...placed, placeLargePlace(seed, kind, map, free, middle, base, [...sites, ...placed])];
  return largeKinds().reduce(place, []);
}

/** Each has random numbers of its own and they come last, so that they leave the rest of the island as it is. */
function placeLargePlace(
  seed: number, kind: LargeKind, map: IslandMap, free: readonly Position[], middle: Position, base: Position, sites: readonly Site[],
): Site {
  const rng = largeRng(seed, RNG_STREAM.largeSite, kind);
  const shuffled = [...free];
  shuffle(rng, shuffled);
  const { terrain, isOutlying } = LARGE_PLACES[kind];
  const isFitting = (tile: Position) => terrain === 'any' || terrain.includes(terrainAt(map, tile));
  const fitting = shuffled.filter(isFitting);
  const byChoice = [...(isOutlying ? fitting : innerFirst(fitting, middle)), ...shuffled.filter((tile) => !isFitting(tile))];
  const outOfSight = byChoice.filter((tile) => distance(tile, base) > CONFIG.sites.largeSeenFrom);
  const position = mostSpacious(outOfSight, sites) ?? mostSpacious(byChoice, sites);
  if (!position) throw new Error(`No room for the ${kind}`);
  return { id: sites.length, kind, position, ...stockLargePlace(seed, kind) };
}

/** The first tile with the spacing to all sites. As for the others, that gives way if the island is too full, first between large places. */
function mostSpacious(tiles: readonly Position[], sites: readonly Site[]): Position | undefined {
  for (let apart = CONFIG.sites.largeSpacing; apart > 0; apart--) {
    const gapTo = (site: Site) => (isLarge(site.kind) ? apart : Math.min(apart, CONFIG.sites.spacing));
    const position = tiles.find((tile) => sites.every((site) => distance(tile, site.position) >= gapTo(site)));
    if (position) return position;
  }
  return undefined;
}

/** The tiles nearest to the middle come first. Otherwise they stay in the order given. */
function innerFirst(tiles: readonly Position[], middle: Position): Position[] {
  const gaps = tiles.map((tile) => distance(tile, middle)).sort((a, b) => a - b);
  const limit = gaps[Math.floor((gaps.length * CONFIG.sites.largeInnerPercent) / 100)] ?? 0;
  const isInner = (tile: Position) => distance(tile, middle) < limit;
  return [...tiles.filter(isInner), ...tiles.filter((tile) => !isInner(tile))];
}
