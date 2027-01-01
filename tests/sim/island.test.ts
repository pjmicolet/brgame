import { describe, expect, it } from 'vitest';
import {
  quadrantAt,
  terrainAt,
} from '../../src/sim/index.ts';
import { soloGame } from './helpers.ts';
import { generateIsland } from '../../src/sim/island.ts';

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

  it('puts the player on the start tile', () => {
    expect(soloGame(42).contestants[0]?.position).toEqual(generateIsland(42).start);
  });
});
