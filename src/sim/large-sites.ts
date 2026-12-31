import { CONFIG } from './config.ts';
import { toPosition } from './grid.ts';
import { stockLargePlace } from './large-loot.ts';
import { isLarge, LARGE_PLACES, largeKinds, largeRng } from './large-places.ts';
import { distance, isSameQuadrant, terrainAt } from './map.ts';
import { RNG_STREAM, shuffle } from './rng.ts';
import type { IslandMap, LargeKind, Position, Site } from './types.ts';

/** One of each large place, none in the quadrant of the base. */
export function placeLargePlaces(seed: number, map: IslandMap, tiles: readonly number[], sites: readonly Site[], base: Position): Site[] {
  const free = tiles.map(toPosition).filter((tile) => !isSameQuadrant(tile, base));
  const place = (placed: Site[], kind: LargeKind) => [...placed, placeLargePlace(seed, kind, map, free, [...sites, ...placed])];
  return largeKinds().reduce(place, []);
}

/** Each has random numbers of its own and they come last, so that they leave the rest of the island as it is. */
function placeLargePlace(seed: number, kind: LargeKind, map: IslandMap, free: readonly Position[], sites: readonly Site[]): Site {
  const rng = largeRng(seed, RNG_STREAM.largeSite, kind);
  const shuffled = [...free];
  shuffle(rng, shuffled);
  const { terrain } = LARGE_PLACES[kind];
  const isFitting = (tile: Position) => terrain === 'any' || terrain.includes(terrainAt(map, tile));
  const byChoice = [...shuffled.filter(isFitting), ...shuffled.filter((tile) => !isFitting(tile))];
  // As for the others, the spacing gives way if the island is too full, first between large places.
  for (let apart = CONFIG.sites.largeSpacing; apart > 0; apart--) {
    const gapTo = (site: Site) => (isLarge(site.kind) ? apart : Math.min(apart, CONFIG.sites.spacing));
    const position = byChoice.find((tile) => sites.every((site) => distance(tile, site.position) >= gapTo(site)));
    if (position) return { id: sites.length, kind, position, ...stockLargePlace(seed, kind) };
  }
  throw new Error(`No room for the ${kind}`);
}
