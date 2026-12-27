import { CONFIG } from './config.ts';
import type { IslandMap, Position, Site, Terrain } from './types.ts';

/** The character that stands for each terrain in `IslandMap.rows`. */
export const TERRAIN_CODES: Readonly<Record<Terrain, string>> = {
  sea: '~',
  beach: '.',
  field: ',',
  forest: 'T',
  hill: 'n',
  mountain: '^',
};

const TERRAIN_BY_CODE = new Map(
  Object.entries(TERRAIN_CODES).map(([terrain, code]) => [code, terrain as Terrain]),
);

/** Anything outside the map is sea. */
export function terrainAt(map: IslandMap, { x, y }: Position): Terrain {
  return TERRAIN_BY_CODE.get(map.rows[y]?.[x] ?? '') ?? 'sea';
}

export function isWalkable(terrain: Terrain): boolean {
  return terrain !== 'sea' && terrain !== 'mountain';
}

/** Which quadrant of the global map a tile is in, as a column and row from the north-west. */
export function quadrantAt({ x, y }: Position): Position {
  const { quadrantTiles } = CONFIG.map;
  return { x: Math.floor(x / quadrantTiles), y: Math.floor(y / quadrantTiles) };
}

export function siteAt(sites: readonly Site[], { x, y }: Position): Site | null {
  return sites.find((site) => site.position.x === x && site.position.y === y) ?? null;
}
