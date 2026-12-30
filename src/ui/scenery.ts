import { CONFIG, isWalkable, terrainAt, type Grave, type IslandMap, type VisibleSite } from '../sim/index.ts';
import { perLargeArt } from './largeArt.ts';
import { hash } from './noise.ts';
import { TILE } from './screen.ts';
import { SCENERY, type Sprite } from './sprites.ts';

/** An upright sprite standing on the ground. Its bottom middle is at `x`, `y` in ground pixels. */
export interface Prop {
  x: number;
  y: number;
  sprite: Sprite;
}

/** Everything standing on the island, listed per row of tiles and from north to south in each. */
export type Scenery = readonly (readonly Prop[])[];

export const SITE_SPRITES: Readonly<Record<VisibleSite['kind'], Sprite>> = {
  lot: SCENERY.lot,
  base: SCENERY.base,
  cache: SCENERY.cache,
  food: SCENERY.food,
  ...perLargeArt(({ sprite }) => sprite),
};

/** How far around a site nothing grows or rises that could hide it, in tiles each way. */
const CLEARED: Partial<Readonly<Record<VisibleSite['kind'], number>>> = { base: 1, ...perLargeArt(({ cleared }) => cleared) };

/**
 * Where on its tile a stone stands: at the left edge, level with someone's feet. That is beside whoever stands there
 * and at the corner of a building, not in front of either.
 */
const STONE_FOOT = { x: 0, y: 12 };
/** Nothing grows or rises this close beside a stone, or in front of it, or a wood would hide it. In tiles. */
const GLADE = { aside: 1, south: 2 };

/** Tiles between the stakes that mark a quadrant boundary. */
const STAKE_SPACING = 4;

export function placeScenery(map: IslandMap, sites: readonly VisibleSite[], graves: readonly Grave[] = []): Scenery {
  const buried = new Set(graves.map(({ position }) => position.y * map.width + position.x));
  const built = new Map(sites.map((site) => [site.position.y * map.width + site.position.x, site]));
  const isCleared = (x: number, y: number) =>
    sites.some(({ kind, position }) => {
      const reach = CLEARED[kind];
      return reach !== undefined && Math.max(Math.abs(position.x - x), Math.abs(position.y - y)) <= reach;
    });
  const isGlade = (x: number, y: number) =>
    graves.some(({ position }) => Math.abs(position.x - x) <= GLADE.aside && y >= position.y && y - position.y <= GLADE.south);
  return Array.from({ length: map.height }, (_, y) => {
    const row: Prop[] = [];
    for (let x = 0; x < map.width; x++) {
      const site = built.get(y * map.width + x);
      if (site) {
        // At the back of its tile, so someone on the tile stands in front of it.
        row.push({ x: x * TILE + 8, y: y * TILE + 9, sprite: SITE_SPRITES[site.kind] });
      } else if (!isCleared(x, y) && !isGlade(x, y)) {
        row.push(...wildScenery(map, x, y));
      }
      if (buried.has(y * map.width + x)) {
        row.push({ x: x * TILE + STONE_FOOT.x, y: y * TILE + STONE_FOOT.y, sprite: SCENERY.tombstone });
      }
      row.push(...stakes(map, x, y));
    }
    return row.sort((a, b) => a.y - b.y || a.x - b.x);
  });
}

function wildScenery(map: IslandMap, x: number, y: number): Prop[] {
  const random = hash(x, y, 20);
  const left = x * TILE;
  const top = y * TILE;
  switch (terrainAt(map, { x, y })) {
    case 'forest':
      // Trees keep near the sides of the tile, leaving room to see someone in the middle.
      if (random % 8 === 0) return [];
      return [
        {
          x: left - 2 + ((random >>> 3) % 5),
          y: top + 3 + ((random >>> 6) % 11),
          sprite: pick(SCENERY.trees, hash(x, y, 21)),
        },
      ];
    case 'mountain':
      return [
        { x: left + 7 + (random % 3), y: top + 12 + ((random >>> 4) % 3), sprite: pick(SCENERY.crags, random >>> 8) },
      ];
    case 'hill':
      if (random % 5 > 2) return [];
      return [{ x: left + 4 + ((random >>> 4) % 9), y: top + 4 + ((random >>> 8) % 5), sprite: SCENERY.mound }];
    default:
      return [];
  }
}

/** Marker stakes along quadrant boundaries, on ground that can be walked. */
function stakes(map: IslandMap, x: number, y: number): Prop[] {
  const { quadrantTiles } = CONFIG.map;
  const onVertical = x % quadrantTiles === 0 && y % STAKE_SPACING === 0;
  const onHorizontal = y % quadrantTiles === 0 && x % STAKE_SPACING === 0;
  if (!onVertical && !onHorizontal) return [];
  if (!isWalkable(terrainAt(map, { x, y }))) return [];
  return [{ x: x * TILE, y: y * TILE, sprite: SCENERY.stake }];
}

const pick = <T>(choices: readonly T[], random: number): T =>
  choices[(random >>> 0) % choices.length] as T;
