import { describe, expect, it } from 'vitest';
import {
  CONFIG,
  createGame,
  isWalkable,
  quadrantAt,
  siteAt,
  terrainAt,
  type IslandMap,
  type Position,
  type SiteKind,
  type Terrain,
} from '../../src/sim/index.ts';
import { generateIsland } from '../../src/sim/island.ts';

const SEEDS = 500;
const key = ({ x, y }: Position) => `${x},${y}`;

function allTiles(map: IslandMap): Position[] {
  return Array.from({ length: map.width * map.height }, (_, i) => ({
    x: i % map.width,
    y: Math.floor(i / map.width),
  }));
}

/** Independent of the generator's own flood fill. */
function reachableFrom(map: IslandMap, start: Position): Set<string> {
  const seen = new Set([key(start)]);
  const queue = [start];
  for (let at = queue.pop(); at; at = queue.pop()) {
    for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0]] as const) {
      const next = { x: at.x + dx, y: at.y + dy };
      if (seen.has(key(next)) || !isWalkable(terrainAt(map, next))) continue;
      seen.add(key(next));
      queue.push(next);
    }
  }
  return seen;
}

describe('island generation', () => {
  it('gives the same island for the same seed, and different ones otherwise', () => {
    expect(generateIsland(42)).toEqual(generateIsland(42));
    expect(generateIsland(42).map).not.toEqual(generateIsland(43).map);
  });

  it('is 8x8 quadrants of 16x16 tiles', () => {
    const { map } = generateIsland(42);
    expect([map.width, map.height]).toEqual([128, 128]);
    expect(map.rows).toHaveLength(128);
    expect(map.rows.every((row) => row.length === 128)).toBe(true);
    expect(quadrantAt({ x: 0, y: 0 })).toEqual({ x: 0, y: 0 });
    expect(quadrantAt({ x: 15, y: 16 })).toEqual({ x: 0, y: 1 });
    expect(quadrantAt({ x: 127, y: 127 })).toEqual({ x: 7, y: 7 });
  });

  it('treats everything off the map as sea', () => {
    const { map } = generateIsland(42);
    for (const position of [{ x: -1, y: 5 }, { x: 128, y: 5 }, { x: 5, y: -1 }, { x: 5, y: 128 }]) {
      expect(terrainAt(map, position)).toBe('sea');
    }
  });

  it(`holds its guarantees across ${SEEDS} seeds`, { timeout: 120_000 }, () => {
    for (let seed = 0; seed < SEEDS; seed++) {
      const { map, sites, start } = generateIsland(seed);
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
        expect(reachable.has(key(site.position)), `${label}: site ${index} reachable`).toBe(true);
        expect(site.items.length, `${label}: site ${index} stocked`).toBeGreaterThan(0);
      });
      expect(siteAt(sites, start), `${label}: start is clear`).toBeNull();
    }
  });

  it('puts the player on the start tile', () => {
    expect(createGame(42).contestants[0]?.position).toEqual(generateIsland(42).start);
  });
});
