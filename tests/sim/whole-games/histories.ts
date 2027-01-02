import { describe, expect, it } from 'vitest';
import { CONFIG, type Contestant, type ContestantId, type HistoryEntry, type Mind, type Reason } from '../../../src/sim/index.ts';
import { qualityOf, refusesToKill } from '../../../src/sim/qualities.ts';
import { feelingToward } from '../../../src/sim/feelings.ts';
import { memoriesOf } from '../../../src/sim/memories.ts';
import { mindWhenWeighed } from './minds.ts';
import type { WholeGame } from './play.ts';

const HAPPENINGS = [
  'killed', 'broke-off', 'stood-up-for', 'left-alone', 'lost', 'died', 'found-body', 'missed-someone', 'heard-death', 'got-out', 'caught-up', 'lost-them', 'starving', 'saved-by-food', 'close-call', 'already-searched', 'robbed',
  'lonely', 'at-peace', 'found-weapon', 'stocked-up', 'holed-up', 'searched-for', 'scouted-coast', 'watched-base', 'gained-modifier', 'lost-modifier',
];
/** Things that only concern whoever went through them. */
const SOLO = [...HAPPENINGS.slice(HAPPENINGS.indexOf('starving')), 'lost-hope', 'found-hope', 'changed-goal', 'used-medicine', 'headed-for-large-place', 'left-large-place', 'went-to-look', 'kept-clear', 'made-off'];

export function checkHistories(games: readonly WholeGame[]): void {
  const runs = games.map(({ state }) => state);

  describe('the history of a whole game', () => {
    it('has true reasons for every decision', () => {
      for (const { history, contestants } of runs) {
        const isTrue = (reason: Reason, entry: HistoryEntry): boolean => {
          const { who, time } = entry;
          const mind = contestants[who]?.mind as Mind;
          switch (reason.type) {
            case 'trait': {
              const then = mindWhenWeighed(entry.reasons);
              return then !== undefined && qualityOf(then, reason.trait) >= 50 === reason.isHigh;
            }
            case 'refuses-to-kill':
              return refusesToKill(mind);
            case 'value':
              return mind.value === reason.value;
            case 'goal': {
              const hasChanged = history.some((e) => e.who === who && e.type === 'changed-goal');
              return hasChanged || mind.goal?.kind === reason.goal;
            }
            case 'feeling': {
              // `mind.feelings` leaves out what they remember, and some of what they remembered then is forgotten by now.
              const rest = mind.feelings.find(({ toward }) => toward === reason.toward);
              const known = { ...mind, experiences: mind.experiences.filter((experience) => experience.time <= time) };
              const weighed = mindWhenWeighed(entry.reasons);
              const then = [known, ...(weighed ? [weighed] : [])].map((one) => feelingToward(one, reason.toward, time));
              return !rest || [rest, ...then].some((feeling) => feeling[reason.feeling] > 0 === reason.isHigh);
            }
            case 'memory': {
              const remembers = mindWhenWeighed(entry.reasons)?.experiences.some(
                (one) => one.kind === reason.memory && one.who === reason.of && one.time === reason.time,
              );
              if (!remembers) return false;
              if (reason.of === null) return reason.time <= time && HAPPENINGS.includes(reason.memory);
              const { death } = contestants[reason.of] as Contestant;
              return reason.time <= time && (reason.memory !== 'death' || (death !== null && death.time <= time));
            }
            default:
              return true;
          }
        };
        const wrong = history.filter((entry) => {
          const isDecision = !HAPPENINGS.includes(entry.type);
          return (
            entry.reasons.length > 0 !== isDecision ||
            (entry.with.length === 0 && !SOLO.includes(entry.type)) ||
            entry.with.includes(entry.who) ||
            !entry.reasons.every((reason) => isTrue(reason, entry))
          );
        });
        expect(wrong).toEqual([]);
        expect(history.every(({ time }, i) => i === 0 || time >= (history[i - 1]?.time ?? 0))).toBe(true);
      }
    });

    it('is small, and so is every mind', () => {
      for (const state of runs) {
        expect(JSON.stringify(state.history).length).toBeLessThan(300_000);
        for (const { mind, ties } of state.contestants) {
          expect(mind && memoriesOf(mind).length).toBeLessThanOrEqual(CONFIG.experiences.most);
          // Those they have memories of and travelled with come on top of passing strangers.
          const most = CONFIG.character.strangersRemembered + CONFIG.experiences.most + ties.length + 4;
          expect(mind?.feelings.length).toBeLessThanOrEqual(most);
        }
      }
    });

    it('has most kinds of decision, and the same tie ending in different ways', () => {
      const all = runs.flatMap(({ history }) => history);
      const seen = new Set(all.map(({ type }) => type));
      for (const type of ['joined', 'refused', 'kept-away', 'stayed', 'argued', 'parted', 'slipped-away', 'refused-food'] as const) {
        expect(seen, type).toContain(type);
      }
      const friendly = runs.flatMap(({ history, contestants }) =>
        history.filter(({ who, with: others }) =>
          contestants[who]?.ties.some((tie) => others.includes(tie.with) && tie.kind !== 'rival'),
        ),
      );
      expect(new Set(friendly.map(({ type }) => type)).size).toBeGreaterThan(4);
    });

    it('gives almost everyone events of their own, each with a cause', () => {
      const quiet: number[] = [];
      for (const run of runs) {
        const isAbout = (id: ContestantId) => run.history.filter(({ who }) => who === id);
        quiet.push(run.contestants.filter(({ id }) => isAbout(id).length < 4).length);
        for (const entry of run.history) {
          const before = run.history.filter((e) => e.who === entry.who && e.time <= entry.time);
          if (entry.type === 'found-hope') expect(before.some(({ type }) => type === 'lost-hope')).toBe(true);
          if (entry.type === 'robbed') {
            expect(run.history.some((e) => e.type === 'robbed-sleeper' && e.with.includes(entry.who) && e.time <= entry.time)).toBe(true);
          }
          if (entry.type === 'heard-death') {
            expect(run.contestants[entry.with[0] as number]?.death?.time).toBeLessThan(entry.time);
          }
        }
      }
      expect(quiet.reduce((sum, one) => sum + one, 0) / runs.length).toBeLessThan(3);
      expect(quiet.filter((count) => count >= 5).length).toBeLessThanOrEqual(runs.length / 5);
    });
  });
}
