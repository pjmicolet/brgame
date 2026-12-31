import { CONFIG } from './config.ts';
import type { IslandMap, Position, Terrain, VisibleSite } from './types.ts';

/** The character that stands for each terrain in `IslandMap.rows`. */
export const TERRAIN_CODES: Readonly<Record<Terrain, string>> = {
  sea: '~',
  beach: '.',
  field: ',',
  forest: 'T',
  hill: 'n',
  mountain: '^',
};

/** By character code, because this is looked up for whole maps at a time. */
const TERRAIN_BY_CODE: Terrain[] = [];
for (const [terrain, code] of Object.entries(TERRAIN_CODES)) {
  TERRAIN_BY_CODE[code.charCodeAt(0)] = terrain as Terrain;
}

/** Anything outside the map is sea. */
export function terrainAt(map: IslandMap, { x, y }: Position): Terrain {
  return TERRAIN_BY_CODE[map.rows[y]?.charCodeAt(x) ?? NaN] ?? 'sea';
}

export function isWalkable(terrain: Terrain): boolean {
  return terrain !== 'sea' && terrain !== 'mountain';
}

/** Which quadrant of the global map a tile is in, as a column and row from the north-west. */
export function quadrantAt({ x, y }: Position): Position {
  const { quadrantTiles } = CONFIG.map;
  return { x: Math.floor(x / quadrantTiles), y: Math.floor(y / quadrantTiles) };
}

export function isSameQuadrant(a: Position, b: Position): boolean {
  const [one, other] = [quadrantAt(a), quadrantAt(b)];
  return one.x === other.x && one.y === other.y;
}

/** Steps between two tiles over open ground. */
export function distance(a: Position, b: Position): number {
  return Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
}

export function siteAt<T extends VisibleSite>(sites: readonly T[], { x, y }: Position): T | null {
  return sites.find((site) => site.position.x === x && site.position.y === y) ?? null;
}
