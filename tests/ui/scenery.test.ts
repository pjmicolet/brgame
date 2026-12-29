import { describe, expect, it } from 'vitest';
import type { IslandMap } from '../../src/sim/index.ts';
import { placeScenery } from '../../src/ui/scenery.ts';
import { TILE } from '../../src/ui/screen.ts';
import { SCENERY } from '../../src/ui/sprites.ts';

const SIZE = 40;
const forest: IslandMap = { width: SIZE, height: SIZE, rows: Array.from({ length: SIZE }, () => 'T'.repeat(SIZE)) };
const position = { x: 20, y: 20 };

describe('the hospital in the landscape', () => {
  const scenery = placeScenery(forest, [{ id: 0, kind: 'hospital', position }]);
  const near = scenery
    .flat()
    .filter(({ x, y }) => Math.abs(Math.floor(x / TILE) - position.x) <= 1 && Math.abs(Math.floor(y / TILE) - position.y) <= 1);

  it('has a sprite of its own, larger than a building', () => {
    expect(near.map(({ sprite }) => sprite)).toContain(SCENERY.hospital);
    expect(SCENERY.hospital.width).toBeGreaterThanOrEqual(SCENERY.lot.width * 1.5);
    expect(SCENERY.hospital.height).toBeGreaterThan(SCENERY.lot.height);
  });

  it('stands clear of trees', () => {
    const isTree = ({ sprite }: { sprite: unknown }) => (SCENERY.trees as readonly unknown[]).includes(sprite);
    expect(placeScenery(forest, []).flat().some(isTree)).toBe(true);
    expect(near.filter(isTree)).toEqual([]);
  });
});
