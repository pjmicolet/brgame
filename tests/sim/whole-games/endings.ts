import { describe, expect, it } from 'vitest';
import { isAlive, isWalkable, simulateGame, terrainAt } from '../../../src/sim/index.ts';
import { addRun, emptyStats, report } from '../../../scripts/stats.ts';
import { placeOfSite } from '../../../src/sim/places.ts';
import { writeEnding } from '../../../src/ui/story.ts';
import type { WholeGame } from './play.ts';

export function checkEndings(games: readonly WholeGame[]): void {
  describe('the end of a whole game', () => {
    it('comes for everyone, on ground that can be walked on', () => {
      for (const { state } of games) {
        expect(state.outcome).not.toBeNull();
        expect(state.outlivesPlayer).toBe(true);
        expect(state.contestants.every((one) => isAlive(one) === (one.death === null))).toBe(true);
        expect(state.contestants.every((one) => isWalkable(terrainAt(state.map, one.position)))).toBe(true);
      }
    });

    it('is the same for the same seed', () => {
      const [{ state }] = games as [WholeGame];
      expect(simulateGame(state.seed)).toEqual(state);
    });

    it('has the dead of a building on its tile', () => {
      let count = 0;
      for (const { state: { sites, contestants } } of games) {
        for (const { death, location, position } of contestants) {
          const site = sites.find((one) => placeOfSite(one) === location?.place);
          if (!death || !site) continue;
          expect(position).toEqual(site.position);
          count++;
        }
      }
      expect(count).toBeGreaterThan(0);
    });

    it('accounts for everyone in the figures', () => {
      for (const { state } of games) {
        const stats = emptyStats();
        addRun(stats, state);
        const dead = Object.values(stats.deathsByDay).flat().reduce((sum, n) => sum + n, 0);
        expect(dead).toBeLessThanOrEqual(50);
        expect(stats.startedByDay[0]).toBe(50);
        expect(report(stats)).toContain('Alive at end of day');
      }
    });

    it('can be told', () => {
      for (const { state } of games) expect(writeEnding(state)).not.toBeNull();
    });
  });
}
