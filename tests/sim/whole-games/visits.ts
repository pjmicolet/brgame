import { describe, expect, it } from 'vitest';
import type { Site } from '../../../src/sim/index.ts';
import type { WholeGame } from './play.ts';

export function checkVisits(games: readonly WholeGame[]): void {
  describe('visits to large places in whole games', () => {
    it('have a reason, and none ends before it began', () => {
      const all = games.flatMap(({ state: { history } }) => history.filter(({ visit }) => visit !== undefined).map((entry) => ({ entry, history })));
      expect(all.length).toBeGreaterThan(0);
      for (const { entry, history } of all) {
        expect(entry.reasons.length).toBeGreaterThan(0);
        if (entry.type !== 'left-large-place') continue;
        const lastBefore = history.findLast((other) => other.who === entry.who && other.visit && other.time < entry.time);
        expect(lastBefore).toMatchObject({ type: 'headed-for-large-place', visit: entry.visit });
      }
    });

    it('are never to the harbour', () => {
      for (const { state: { sites, history, contestants } } of games) {
        const visited = history.filter(({ visit }) => visit).map(({ site }) => sites[site as number]?.kind);
        expect(visited.length).toBeGreaterThan(0);
        expect(visited).not.toContain('harbour');
        expect(contestants.filter(({ death }) => death?.cause === 'soldiers')).toEqual([]);
      }
    });

    it('are to a hospital that they learned of by sight, by radar or from a companion', () => {
      for (const { state, events } of games) {
        const { seed } = state;
        const hospital = state.sites.find(({ kind }) => kind === 'hospital') as Site;
        const noticed = new Set(events.flatMap((event) => (event.type === 'learned-of-place' && event.site === hospital.id ? [event.contestantId] : [])));
        const knowing = state.contestants.filter(({ discovered }) => discovered.includes(hospital.id));
        const hadCompany = new Set(state.history.flatMap((entry) => (entry.type === 'joined' ? [entry.who, ...entry.with] : [])));
        expect(knowing.length, `seed ${seed}`).toBeGreaterThan(0);
        for (const { id } of knowing) expect(noticed.has(id) || hadCompany.has(id), `seed ${seed}, ${id}`).toBe(true);
        const entered = events.flatMap((event) => (event.type === 'entered' && event.placeKind === 'hospital' ? [event.contestantId] : []));
        for (const id of entered) expect(knowing.map((one) => one.id)).toContain(id);
      }
    });
  });
}
