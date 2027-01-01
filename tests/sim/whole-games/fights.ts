import { describe, expect, it } from 'vitest';
import { CONFIG, isAlive, type Contestant, type ContestantId, type GameState, type Mind } from '../../../src/sim/index.ts';
import { refusesToKill } from '../../../src/sim/qualities.ts';
import type { WholeGame } from './play.ts';

const killersOf = ({ contestants }: GameState) => contestants.filter(({ isKiller }) => isKiller);

export function checkFights(games: readonly WholeGame[]): void {
  const runs = games.map(({ state }) => state);

  describe('fights in whole games', () => {
    it('end, each with a cause, and deaths that match them', () => {
      const ends = new Set<string>();
      for (const { fights, contestants, history } of runs) {
        expect(fights.length).toBeGreaterThan(5);
        for (const { between: [a, b], turns, end, by, time, sides, dead } of fights) {
          ends.add(end);
          expect(turns).toBeGreaterThan(0);
          expect(turns).toBeLessThanOrEqual((CONFIG.fighting.mostTurns * (sides?.flat().length ?? 2)) / 2);
          const cause = history.find((entry) => entry.who === a && entry.type === 'attacked' && entry.time === time && entry.with.includes(b));
          expect(cause?.reasons.length).toBeGreaterThan(0);
          expect(refusesToKill(contestants[a]?.mind as Mind)).toBe(false);
          const loser = contestants[by === a ? b : a] as Contestant;
          for (const id of dead ?? []) {
            const killer = contestants[id]?.death?.by as ContestantId;
            expect(contestants[id]?.death).toMatchObject({ cause: 'killed', time });
            expect(sides?.findIndex((side) => side.includes(killer))).toBe(sides?.[0]?.includes(id) ? 1 : 0);
          }
          if (end === 'death' && !sides) expect(loser.death).toMatchObject({ cause: 'killed', by, time });
        }
        const killings = fights.reduce((sum, { end, dead }) => sum + (dead?.length ?? Number(end === 'death')), 0);
        expect(contestants.filter(({ death }) => death?.cause === 'killed')).toHaveLength(killings);
        const decided = history.filter(({ type }) => ['fled', 'offered-peace', 'made-peace'].includes(type));
        expect(decided.every(({ reasons }) => reasons.length > 0)).toBe(true);
      }
      expect([...ends]).toEqual(expect.arrayContaining(['death', 'flight', 'truce']));
    });

    it('lose nothing in a fight: what the dead carried goes to someone', () => {
      for (const { contestants } of runs) {
        const robbed = contestants.filter(({ death }) => death?.cause === 'killed');
        expect(robbed.every(({ items }) => items.length === 0)).toBe(true);
      }
    });

    it('are fought with guns that someone loaded with ammunition they found', () => {
      expect(games.some(({ events }) => events.some(({ type }) => type === 'loaded-gun'))).toBe(true);
    });
  });

  describe('killers in whole games', () => {
    it('kill, and can be killed', () => {
      const killed = runs.map((run) => run.contestants.filter(({ death }) => killersOf(run).some(({ id }) => id === death?.by)).length);
      expect(Math.max(...killed)).toBeGreaterThan(2);
      expect(killed.reduce((sum, one) => sum + one, 0)).toBeGreaterThan(runs.length);
      expect(runs.flatMap(killersOf).some((one) => !isAlive(one) && one.death?.by != null)).toBe(true);
    });

    it('are never in a group, and never lose hope or take revenge', () => {
      for (const { contestants, history, groups } of runs) {
        const ids = contestants.filter(({ isKiller }) => isKiller).map(({ id }) => id);
        expect(groups.flatMap(({ members }) => members).filter((id) => ids.includes(id))).toEqual([]);
        expect(history.filter(({ who, type }) => ids.includes(who) && ['joined', 'lost-hope', 'took-up-revenge'].includes(type))).toEqual([]);
      }
    });
  });
}
