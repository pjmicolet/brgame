import { describe, expect, it } from 'vitest';
import { CONFIG, type ContestantId } from '../../../src/sim/index.ts';
import type { WholeGame } from './play.ts';

const HOUR = 3600;
const STEPS = ['took-up-revenge', 'set-out', 'asked-about', 'got-lead', 'found-target', 'confronted', 'settled-score', 'gave-up-revenge', 'learned-who'];

export function checkRevenge(games: readonly WholeGame[]): void {
  const runs = games.map(({ state }) => state);

  describe('revenge in whole games', () => {
    it('is never on someone without knowing what they did', () => {
      for (const { history, killings, fights } of runs) {
        for (const { who, with: [target, victim], wrong, time } of history.filter(({ type }) => type === 'took-up-revenge')) {
          if (victim !== undefined) expect(killings.find((one) => one.victim === victim && one.by === target)?.knownTo).toContain(who);
          else if (wrong === 'hurt') expect(fights.some((one) => one.time === time)).toBe(true);
          else expect(wrong).toBe('stole-food');
        }
      }
    });

    it('has a reason for every step, in an order that makes sense', () => {
      let hunts = 0;
      for (const { history } of runs) {
        expect(history.filter(({ type, reasons }) => STEPS.includes(type) && reasons.length === 0)).toEqual([]);
        const state = new Map<ContestantId, { target: ContestantId; isOut: boolean }>();
        for (const { who, type, with: [target] } of history) {
          if (type === 'took-up-revenge') {
            hunts++;
            state.set(who, { target: target as ContestantId, isOut: false });
          } else if (type === 'set-out') {
            expect(state.get(who)?.target).toBe(target);
            state.set(who, { target: target as ContestantId, isOut: true });
          } else if (['got-lead', 'found-target', 'confronted'].includes(type)) {
            expect(state.get(who)).toEqual({ target, isOut: true });
          } else if (type === 'settled-score' || type === 'gave-up-revenge') state.delete(who);
        }
      }
      expect(hunts).toBeGreaterThan(2 * runs.length);
    });

    it('has no hunt that outlasts its limit', () => {
      for (const { contestants, time } of runs) {
        for (const { mind, death } of contestants) {
          if (!mind?.revenge?.setOutAt) continue;
          const hours = ((death?.time ?? time) - mind.revenge.setOutAt) / HOUR;
          // They think of it between one thing and the next, the longest of which is a night's sleep.
          expect(hours).toBeLessThanOrEqual(CONFIG.revenge.huntHours + 12);
        }
      }
    });
  });
}
