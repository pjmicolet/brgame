import { describe, expect, it } from 'vitest';
import { CONFIG, isWalkable, quadrantAt, targetZoneCount, terrainAt, type DraftState, type LargeKind, type Position, type Site, type SiteKind } from '../../../src/sim/index.ts';
import { tilesWhere, toPosition } from '../../../src/sim/grid.ts';
import { noticeLargePlaces } from '../../../src/sim/knowledge.ts';
import { isLarge, largeKinds } from '../../../src/sim/large-places.ts';
import { distance } from '../../../src/sim/map.ts';
import { explore } from '../../../src/sim/paths.ts';
import { describePlace, placeOfSite } from '../../../src/sim/places.ts';
import { middleOf } from '../../../src/sim/regions.ts';
import { drawZones, sparedZones } from '../../../src/sim/zones.ts';
import { gameOf, islandOf, type Seeds } from '../games.ts';
import { unlocked } from '../helpers.ts';

const key = ({ x, y }: Position) => `${x},${y}`;
const areaOf = (position: Position) => key(quadrantAt(position));
const hospitalOf = ({ sites }: { sites: readonly Site[] }) => sites.find(({ kind }) => kind === 'hospital') as Site;
const mean = (values: readonly number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;

export function checkLargeSites(seeds: Seeds): void {
  describe('where the large places are', () => {
    it('are nearer the middle than most land, still apart, except for the harbour', () => {
      const gaps = new Map<LargeKind, number[]>(largeKinds().map((kind) => [kind, []]));
      const landGaps: number[] = [];
      for (const seed of seeds) {
        const { map, sites } = islandOf(seed);
        const land = tilesWhere((tile) => isWalkable(terrainAt(map, toPosition(tile))));
        const middle = middleOf(land);
        landGaps.push(mean(land.map((tile) => distance(toPosition(tile), middle))));
        const large = sites.filter(({ kind }) => isLarge(kind));
        for (const { kind, position } of large) gaps.get(kind as LargeKind)?.push(distance(position, middle));
        for (const one of large) {
          const others = large.filter(({ id }) => id !== one.id).map(({ position }) => distance(position, one.position));
          expect(Math.min(...others), `seed ${seed}, ${one.kind}`).toBeGreaterThanOrEqual(CONFIG.sites.largeSpacing);
        }
      }
      const gapOf = (kind: LargeKind) => mean(gaps.get(kind) ?? []);
      for (const kind of ['hospital', 'mine', 'power-station'] as const) expect(gapOf(kind), kind).toBeLessThan(mean(landGaps));
      // Both stand on a beach.
      expect(gapOf('lighthouse')).toBeLessThan(gapOf('harbour') - 5);
    });
  });

  it('the large places are known to nobody at the start', () => {
    for (const game of seeds.slice(0, 40).map(gameOf)) {
      expect(game.contestants.filter(({ discovered }) => discovered.length > 0)).toEqual([]);
      const later = { ...game, time: 5 * 3600, contestants: [...game.contestants] } as DraftState;
      expect(noticeLargePlaces(later)).toEqual([]);
    }
  });

  describe('where the hospital is', () => {
    const islands = seeds.map(islandOf);

    it('is one place on each island that can be walked to, apart from the rest', () => {
      islands.forEach(({ map, sites, start }, i) => {
        const label = `seed ${seeds[i]}`;
        expect(sites.filter(({ kind }) => kind === 'hospital'), label).toHaveLength(1);
        const hospital = hospitalOf({ sites });
        expect(sites.slice(hospital.id).map(({ kind }) => kind), label).toEqual(largeKinds());
        expect(isWalkable(terrainAt(map, hospital.position)), label).toBe(true);
        expect(areaOf(hospital.position), label).not.toBe(areaOf(start));
        expect(explore(map, start, [], 128 * 128).includes(hospital.position), label).toBe(true);
        const gaps = sites
          .filter(({ id }) => id !== hospital.id)
          .map(({ position: { x, y } }) => Math.abs(x - hospital.position.x) + Math.abs(y - hospital.position.y));
        expect(Math.min(...gaps), label).toBeGreaterThanOrEqual(CONFIG.sites.spacing);
      });
      expect(new Set(islands.map((island) => areaOf(hospitalOf(island).position))).size).toBeGreaterThan(Math.min(20, seeds.length / 5));
    });

    it('has the same rooms and things on each island, but for the back door', () => {
      const layouts = seeds.map(gameOf).map((game) => describePlace(unlocked(game), placeOfSite(hospitalOf(game))));
      expect(new Set(layouts.map(({ building }) => building)).size).toBe(2);
      expect(new Set(layouts.map(({ things }) => JSON.stringify(things))).size).toBe(1);
    });

    it('never closes on days 1 to 5, nor do the other large places, and may close later, without closing less of the island', () => {
      expect(CONFIG.zones.largePlaceOpenDays).toBe(5);
      const closings: { kind: SiteKind; day: number }[] = [];
      for (const seed of seeds) {
        const { map, sites } = islandOf(seed);
        const large = sites.filter(({ kind }) => isLarge(kind));
        let active: Position[] = [];
        for (let day = 2; day <= CONFIG.run.days; day++) {
          const spared = sparedZones(sites, day);
          expect(spared.map(key)).toEqual(day <= 5 ? large.map(({ position }) => areaOf(position)) : []);
          active = drawZones({ seed, map, sites }, active, day);
          // No island in this range has to settle for fewer.
          expect(active.length, `seed ${seed}, day ${day}`).toBe(targetZoneCount(map, day));
          const closed = new Set(active.map(key));
          closings.push(...large.filter(({ position }) => closed.has(areaOf(position))).map(({ kind }) => ({ kind, day })));
        }
      }
      expect(new Set(closings.map(({ day }) => day))).toEqual(new Set([6, 7]));
      for (const large of largeKinds()) expect(closings.filter(({ kind, day }) => kind === large && day === 7).length, large).toBeGreaterThan(seeds.length / 10);
    });
  });
}
