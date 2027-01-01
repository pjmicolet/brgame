import { describe, expect, it } from 'vitest';
import { actionCost, CONFIG, isWalkable, landQuadrants, quadrantAt, step, terrainAt, type Action, type IslandMap, type Position } from '../../../src/sim/index.ts';
import { tilesWhere, toPosition } from '../../../src/sim/grid.ts';
import { aloneOn, type Seeds } from '../games.ts';
import { accept, patchContestant, playerOf, WELL_FED } from '../helpers.ts';

const DAY = 24 * 3600;
const EAST: Action = { type: 'move', direction: 'east' };
const sleep = (hours: number): Action => ({ type: 'sleep', hours });
const key = ({ x, y }: Position) => `${x},${y}`;
const walkableTiles = (map: IslandMap) => tilesWhere((tile) => isWalkable(terrainAt(map, toPosition(tile)))).map(toPosition);

export function checkEscapingZones(seeds: Seeds): void {
  describe('escape guarantee', () => {
    const game = aloneOn(42);
    // Someone barely alive, who sleeps a full night and spends the rest of the day walking.
    const dying = { ...playerOf(game), health: 1 };
    // The last step must end before dawn, not at it.
    const reach = Math.floor((DAY - 1 - actionCost(dying, sleep(8))) / actionCost(dying, EAST));

    const { width, height } = game.map;
    const indexOf = ({ x, y }: Position) => y * width + x;

    /** Tiles safe today from which no land that is safe tomorrow is in reach. Own search. */
    function trapped(tiles: Position[], active: readonly Position[], next: readonly Position[]) {
      const [today, tomorrow] = [new Set(active.map(indexOf)), new Set(next.map(indexOf))];
      const open = tiles.filter((tile) => !today.has(indexOf(quadrantAt(tile))));
      // Tiles nobody can be on stay at -1, which no path improves on.
      const distance = new Float64Array(width * height).fill(-1);
      const queue: Position[] = [];
      for (const tile of open) {
        const closes = tomorrow.has(indexOf(quadrantAt(tile)));
        distance[indexOf(tile)] = closes ? Infinity : 0;
        if (!closes) queue.push(tile);
      }
      for (const { x, y } of queue) {
        const steps = (distance[indexOf({ x, y })] as number) + 1;
        for (const next of [{ x: x + 1, y }, { x: x - 1, y }, { x, y: y + 1 }, { x, y: y - 1 }]) {
          if (steps < (distance[indexOf(next)] as number)) {
            distance[indexOf(next)] = steps;
            queue.push(next);
          }
        }
      }
      return open.filter((tile) => (distance[indexOf(tile)] as number) > reach);
    }

    it('checks something real', () => {
      expect(reach).toBe(31);
      const land = walkableTiles(game.map);
      const everything = landQuadrants(game.map);
      expect(trapped(land, [], everything)).toHaveLength(land.length);
      expect(trapped(land, [], [])).toEqual([]);
    });

    it('holds from every safe tile on every day on every seed', () => {
      for (const seed of seeds) {
        let state = patchContestant(aloneOn(seed), 0, { collar: 'disarmed', ...WELL_FED });
        const tiles = walkableTiles(state.map);
        const onLand = new Set(tiles.map((tile) => key(quadrantAt(tile))));
        expect(new Set(landQuadrants(state.map).map(key))).toEqual(onLand);

        const base = key(quadrantAt(state.sites.find(({ kind }) => kind === 'base')?.position as Position));
        let days = 0;
        const check = (day: number) => {
          const { active, announced } = state.zones;
          const label = `seed ${seed}, day ${day}`;
          expect(trapped(tiles, active, announced), label).toEqual([]);
          expect(announced.every((q) => onLand.has(key(q))), label).toBe(true);
          expect(new Set(announced.map(key)).size, label).toBe(announced.length);
          expect(announced.some((q) => key(q) === base), `${label}: base`).toBe(day < 7);
          expect(active.some((q) => key(q) === base), `${label}: base`).toBe(day > 1);
          const target = Math.round((onLand.size * (CONFIG.zones.closedPercentByDay[day] ?? 0)) / 100);
          expect(announced.length, label).toBeLessThanOrEqual(target);
          days++;
        };
        check(1);
        while (state.outcome === null) {
          const result = step(state, sleep(10));
          state = accept(result);
          for (const event of result.ok ? result.events : []) if (event.type === 'dawn') check(event.day);
        }
        expect(days).toBe(7);
      }
    });
  });
}
