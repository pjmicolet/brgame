import { describe, expect, it } from 'vitest';
import { CONFIG, isWalkable, quadrantAt, siteAt, terrainAt, type IslandMap, type Position, type SiteKind, type Terrain } from '../../../src/sim/index.ts';
import { isLarge } from '../../../src/sim/large-places.ts';
import { distance } from '../../../src/sim/map.ts';
import { islandOf, type Seeds } from '../games.ts';

const key = ({ x, y }: Position) => `${x},${y}`;

function allTiles(map: IslandMap): Position[] {
  return Array.from({ length: map.width * map.height }, (_, i) => ({
    x: i % map.width,
    y: Math.floor(i / map.width),
  }));
}

/** Independent of the generator's own flood fill. */
function reachableFrom(
  map: IslandMap,
  start: Position,
  allowed: (tile: Position) => boolean = () => true,
): { size: number; has: (tile: Position) => boolean } {
  // One tile wider than the map on every side, so that steps off the map have a place too.
  const indexOf = ({ x, y }: Position) => (y + 1) * (map.width + 2) + x + 1;
  const seen = new Uint8Array((map.width + 2) * (map.height + 2));
  seen[indexOf(start)] = 1;
  let size = 1;
  const queue = [start];
  for (let at = queue.pop(); at; at = queue.pop()) {
    for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0]] as const) {
      const next = { x: at.x + dx, y: at.y + dy };
      if (seen[indexOf(next)] === 1 || !isWalkable(terrainAt(map, next)) || !allowed(next)) continue;
      seen[indexOf(next)] = 1;
      size++;
      queue.push(next);
    }
  }
  return { size, has: (tile) => seen[indexOf(tile)] === 1 };
}

export function checkTerrain(seeds: Seeds): void {
  describe('the terrain and sites of the island', () => {
    it('holds its guarantees on every seed', () => {
      for (const seed of seeds) {
        const { map, sites, start } = islandOf(seed);
        const label = `seed ${seed}`;
        const tiles = allTiles(map);

        const edge = tiles.filter(
          ({ x, y }) => x === 0 || y === 0 || x === map.width - 1 || y === map.height - 1,
        );
        expect(edge.every((tile) => terrainAt(map, tile) === 'sea'), `${label}: edge`).toBe(true);

        const walkable = tiles.filter((tile) => isWalkable(terrainAt(map, tile)));
        const reachable = reachableFrom(map, start);
        expect(reachable.size, `${label}: connected`).toBe(walkable.length);
        expect(walkable.length / tiles.length, `${label}: land`).toBeGreaterThan(0.35);

        const terrains = new Set<Terrain>(tiles.map((tile) => terrainAt(map, tile)));
        expect(terrains.size, `${label}: all six terrains`).toBe(6);

        const count = (kind: SiteKind) => sites.filter((site) => site.kind === kind).length;
        expect({ lot: count('lot'), cache: count('cache'), food: count('food') }, label).toEqual(
          CONFIG.sites.counts,
        );
        expect(new Set(sites.map((site) => key(site.position))).size, label).toBe(sites.length);
        sites.forEach((site, index) => {
          expect(site.id).toBe(index);
          expect(reachable.has(site.position), `${label}: site ${index} reachable`).toBe(true);
          const stocked = site.kind === 'hospital' ? site.loot !== 'stripped' : site.kind !== 'base';
          expect(site.items.length > 0, `${label}: site ${index} stocked`).toBe(stocked);
        });

        expect([count('base'), count('hospital')], label).toEqual([1, 1]);
        expect(siteAt(sites, start)?.kind, `${label}: start`).toBe('base');
        const inSight = sites.filter(({ kind, position }) => isLarge(kind) && distance(position, start) <= CONFIG.sites.largeSeenFrom);
        expect(inSight, `${label}: large places in sight of the base`).toEqual([]);
        const home = quadrantAt(start);
        const inBase = (tile: Position) => {
          const { x, y } = quadrantAt(tile);
          return x === home.x && y === home.y;
        };
        expect(tiles.filter(inBase).some((t) => terrainAt(map, t) === 'sea'), `${label}: inland`).toBe(false);
        const outside = walkable.filter((tile) => !inBase(tile));
        const rest = reachableFrom(map, outside[0] as Position, (tile) => !inBase(tile));
        expect(rest.size, `${label}: connected without the base`).toBe(outside.length);
      }
    });
  });
}
