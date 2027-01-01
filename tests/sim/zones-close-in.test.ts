import { expect, it } from 'vitest';
import { CONFIG, quadrantAt, targetZoneCount, type Position, type Site } from '../../src/sim/index.ts';
import { generateIsland } from '../../src/sim/island.ts';
import { closeIn } from './every-seed/closing-in.ts';
import { drawZones } from '../../src/sim/zones.ts';

const key = ({ x, y }: Position) => y * CONFIG.map.quadrants + x;

it('differs from seed to seed, even on the same island', () => {
  const island = generateIsland(1);
  const weeks = Array.from({ length: 20 }, (_, seed) => closeIn(seed, island));
  expect(new Set(weeks.map(({ closed }) => JSON.stringify(closed))).size).toBe(20);
  expect(new Set(weeks.map(({ last }) => key(last))).size).toBeGreaterThan(4);
  expect(closeIn(1, island)).toEqual(weeks[1]);
});

it('closes fewer areas when more would cut the land in two', () => {
  const road = ','.repeat(128);
  const map = { width: 128, height: 128, rows: Array.from({ length: 128 }, (_, y) => (y === 8 ? road : '~'.repeat(128))) };
  const hospitalAt = (id: number, x: number): Site => ({ id, kind: 'hospital', position: { x, y: 8 }, items: [] });
  const day = CONFIG.zones.largePlaceOpenDays;
  const draw = (seed: number, sites: Site[]) => drawZones({ seed, map, sites }, [], day);
  expect(targetZoneCount(map, day)).toBe(2);
  for (let seed = 0; seed < 30; seed++) {
    expect(draw(seed, [hospitalAt(0, 0), hospitalAt(1, 127)])).toEqual([]);
    for (const { x } of draw(seed, [hospitalAt(0, 0)])) expect(x).toBeGreaterThan(quadrantAt({ x: 64, y: 8 }).x);
  }
});
