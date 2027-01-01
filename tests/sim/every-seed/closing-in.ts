import { describe, expect, it } from 'vitest';
import { CONFIG, isWalkable, landQuadrants, terrainAt, type IslandMap, type Position, type Site } from '../../../src/sim/index.ts';
import { tilesWhere, toPosition } from '../../../src/sim/grid.ts';
import { isLarge } from '../../../src/sim/large-places.ts';
import { distance } from '../../../src/sim/map.ts';
import { explore, nearest } from '../../../src/sim/paths.ts';
import { isOnePiece } from '../../../src/sim/regions.ts';
import { drawZones, escapeCheck, lastArea, permanentZones, quadrantOfTile } from '../../../src/sim/zones.ts';
import { islandOf, type Seeds } from '../games.ts';

const DAYS = Array.from({ length: CONFIG.run.days }, (_, i) => i + 1);
const LAST_DAY = CONFIG.run.days;
const key = ({ x, y }: Position) => y * CONFIG.map.quadrants + x;

interface Week {
  seed: number;
  map: IslandMap;
  sites: readonly Site[];
  last: Position;
  /** The areas closed on each day, from day 1. */
  closed: Position[][];
}

export function closeIn(seed: number, { map, sites }: Pick<Week, 'map' | 'sites'>): Week {
  const closed: Position[][] = [];
  for (const day of DAYS) closed.push(drawZones({ seed, map, sites }, closed.at(-1) ?? [], day));
  return { seed, map, sites, last: lastArea({ seed, map, sites }), closed };
}

const walkableTiles = (map: IslandMap) => tilesWhere((tile) => isWalkable(terrainAt(map, toPosition(tile))));
const closedOn = ({ closed }: Week, day: number) => new Set((closed[day - 1] ?? []).map(key));
const openOn = (week: Week, day: number) => landQuadrants(week.map).filter((area) => !closedOn(week, day).has(key(area)));
const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;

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

export function checkClosingIn(seeds: Seeds): void {
  describe('the zones of a week', () => {
    const weeks = seeds.map((seed) => closeIn(seed, islandOf(seed)));

    it('keeps closed what has closed', () => {
      for (const week of weeks) {
        for (const day of DAYS.slice(1)) {
          for (const area of closedOn(week, day - 1)) expect(closedOn(week, day), `seed ${week.seed}, day ${day}`).toContain(area);
        }
      }
    });

    it('brings the open land nearer to the last area every day, on average', () => {
      const gaps = DAYS.map((day) => mean(weeks.map((week) => mean(openOn(week, day).map((area) => distance(area, week.last))))));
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
      const surprises = weeks.filter(isSurprise).length;
      expect(surprises / weeks.length).toBeGreaterThan(0.05);
      expect(surprises / weeks.length).toBeLessThan(0.6);
    });

    it('never closes the last area, which is near the middle and is not that of the base', () => {
      for (const week of weeks) {
        expect(closedOn(week, LAST_DAY).has(key(week.last)), `seed ${week.seed}`).toBe(false);
        expect(distance(week.last, { x: 3.5, y: 3.5 }), `seed ${week.seed}`).toBeLessThanOrEqual(5);
      }
    });

    it('keeps the open land in one piece and traps nobody', () => {
      for (const week of weeks) {
        const walkable = walkableTiles(week.map);
        for (const day of DAYS) {
          const label = `seed ${week.seed}, day ${day}`;
          const closed = closedOn(week, day);
          expect(isOnePiece(walkable.filter((tile) => !closed.has(quadrantOfTile(tile)))), label).toBe(true);
          if (day > 1) expect(escapeCheck(walkable, closedOn(week, day - 1))(closed), label).toBe(true);
        }
      }
    });

    it('leaves time to visit all four large places on nearly every island', () => {
      expect(weeks.filter((week) => largePlacesVisited(week) === 4).length / weeks.length).toBeGreaterThanOrEqual(0.98);
    });
  });
}
