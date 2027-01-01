import { expect, it } from 'vitest';
import { CONFIG, isWalkable, landQuadrants, quadrantAt, targetZoneCount, terrainAt, type IslandMap, type Position, type Site } from '../../src/sim/index.ts';
import { tilesWhere, toPosition } from '../../src/sim/grid.ts';
import { generateIsland } from '../../src/sim/island.ts';
import { isLarge } from '../../src/sim/large-places.ts';
import { distance } from '../../src/sim/map.ts';
import { explore, nearest } from '../../src/sim/paths.ts';
import { isOnePiece } from '../../src/sim/regions.ts';
import { drawZones, escapeCheck, lastArea, permanentZones, quadrantOfTile } from '../../src/sim/zones.ts';

const DAYS = Array.from({ length: CONFIG.run.days }, (_, i) => i + 1);
const LAST_DAY = CONFIG.run.days;
const key = ({ x, y }: Position) => y * CONFIG.map.quadrants + x;

interface Week {
  seed: number;
  map: IslandMap;
  sites: Site[];
  last: Position;
  /** The areas closed on each day, from day 1. */
  closed: Position[][];
}

function closeIn(seed: number, { map, sites }: { map: IslandMap; sites: Site[] }): Week {
  const closed: Position[][] = [];
  for (const day of DAYS) closed.push(drawZones({ seed, map, sites }, closed.at(-1) ?? [], day));
  return { seed, map, sites, last: lastArea({ seed, map, sites }), closed };
}

const WEEKS = Array.from({ length: 100 }, (_, seed) => closeIn(seed, generateIsland(seed)));

const walkableTiles = (map: IslandMap) => tilesWhere((tile) => isWalkable(terrainAt(map, toPosition(tile))));
const closedOn = ({ closed }: Week, day: number) => new Set((closed[day - 1] ?? []).map(key));
const openOn = (week: Week, day: number) => landQuadrants(week.map).filter((area) => !closedOn(week, day).has(key(area)));
const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;

it('keeps closed what has closed', () => {
  for (const week of WEEKS) {
    for (const day of DAYS.slice(1)) {
      for (const area of closedOn(week, day - 1)) expect(closedOn(week, day), `seed ${week.seed}, day ${day}`).toContain(area);
    }
  }
});

it('brings the open land nearer to the last area every day, on average', () => {
  const gaps = DAYS.map((day) => mean(WEEKS.map((week) => mean(openOn(week, day).map((area) => distance(area, week.last))))));
  for (const [i, gap] of gaps.slice(1).entries()) expect(gap, `day ${i + 2}`).toBeLessThan(gaps[i] as number);
  expect(gaps.at(-1)).toBeLessThan(0.75 * (gaps[0] as number));
});

it('leaves room for chance: now and then an area beside the last one closes while one far from it is open', () => {
  const isSurprise = (week: Week) => {
    const gapTo = (area: Position) => distance(area, week.last);
    const base = permanentZones(week.sites).map(key);
    const isNearClosed = (week.closed[LAST_DAY - 1] ?? []).some((area) => gapTo(area) === 1 && !base.includes(key(area)));
    return isNearClosed && openOn(week, LAST_DAY).some((area) => gapTo(area) >= 5);
  };
  const surprises = WEEKS.filter(isSurprise).length;
  expect(surprises).toBeGreaterThan(5);
  expect(surprises).toBeLessThan(60);
});

it('differs from seed to seed, even on the same island', () => {
  const island = generateIsland(1);
  const weeks = Array.from({ length: 20 }, (_, seed) => closeIn(seed, island));
  expect(new Set(weeks.map(({ closed }) => JSON.stringify(closed))).size).toBe(20);
  expect(new Set(weeks.map(({ last }) => key(last))).size).toBeGreaterThan(4);
  expect(closeIn(1, island)).toEqual(weeks[1]);
});

it('never closes the last area, which is near the middle and is not that of the base', () => {
  for (const week of WEEKS) {
    expect(closedOn(week, LAST_DAY).has(key(week.last)), `seed ${week.seed}`).toBe(false);
    expect(distance(week.last, { x: 3.5, y: 3.5 }), `seed ${week.seed}`).toBeLessThanOrEqual(5);
  }
});

it('keeps the open land in one piece and traps nobody', () => {
  for (const week of WEEKS) {
    const walkable = walkableTiles(week.map);
    for (const day of DAYS) {
      const label = `seed ${week.seed}, day ${day}`;
      const closed = closedOn(week, day);
      expect(isOnePiece(walkable.filter((tile) => !closed.has(quadrantOfTile(tile)))), label).toBe(true);
      if (day > 1) expect(escapeCheck(walkable, closedOn(week, day - 1))(closed), label).toBe(true);
    }
  }
});

/** Walks 12 hours a day, always to the nearest one left, and spends 4 hours in each. */
function largePlacesVisited({ map, sites, closed }: Week): number {
  const HOURS_A_DAY = 12;
  const TILES_AN_HOUR = 8;
  let left = sites.filter(({ kind }) => isLarge(kind) && kind !== 'harbour');
  let position = sites.find(({ kind }) => kind === 'base')?.position as Position;
  let hours = 0;
  while (left.length > 0) {
    const areas = closed[Math.floor(hours / HOURS_A_DAY)];
    if (!areas) break;
    const reach = explore(map, position, areas, map.width * map.height);
    const next = nearest(reach, (tile) => left.some((site) => distance(tile, site.position) === 0));
    if (next === -1) break;
    hours += reach.steps(next) / TILES_AN_HOUR + 4;
    position = reach.tile(next);
    left = left.filter((site) => distance(site.position, position) > 0);
  }
  return 4 - left.length;
}

it('leaves time to visit all four large places on nearly every island', () => {
  expect(WEEKS.filter((week) => largePlacesVisited(week) === 4).length).toBeGreaterThanOrEqual(98);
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
