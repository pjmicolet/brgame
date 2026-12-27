import { describe, expect, it } from 'vitest';
import { addRun, emptyStats, report } from '../../scripts/stats.ts';
import { simulateGame, type Contestant, type Death, type GameState } from '../../src/sim/index.ts';
import { setUpGame } from '../../src/sim/game.ts';

const HOUR = 3600;
const DAY = 24 * HOUR;

describe('simulation figures', () => {
  it('put each death on the right day', () => {
    const deaths: (Death | null)[] = [
      null,
      { cause: 'hunger', time: 2 * DAY - 1 },
      { cause: 'kill-zone', time: 2 * DAY },
      { cause: 'hunger', time: 2 * DAY + 1 },
      { cause: 'detonation', time: 7 * DAY },
    ];
    const start = setUpGame(1, { contestants: deaths.length });
    const run: GameState = {
      ...start,
      contestants: start.contestants.map((c, id) => ({ ...c, death: deaths[id] ?? null })),
    };
    const stats = emptyStats();
    addRun(stats, run);
    expect(stats.aliveByDay).toEqual([5, 3, 2, 2, 2, 2, 2]);
    expect(stats.startedByDay).toEqual([5, 5, 3, 2, 2, 2, 2]);
    expect(stats.deathsByDay.hunger).toEqual([0, 1, 1, 0, 0, 0, 0]);
    expect(stats.deathsByDay['kill-zone']).toEqual([0, 1, 0, 0, 0, 0, 0]);
    expect(stats.deathsByDay.detonation).toEqual([0, 0, 0, 0, 0, 0, 1]);
  });

  it('count contacts for both people, new and repeated, and friendly pairs that met', () => {
    const start = setUpGame(1, { contestants: 5 });
    const ties: Contestant['ties'][] = [
      [],
      [{ kind: 'friend', with: 2 }],
      [{ kind: 'friend', with: 1 }],
      [{ kind: 'rival', with: 4 }],
      [{ kind: 'rival', with: 3 }],
    ];
    const at = { x: 0, y: 0 };
    const stats = emptyStats();
    addRun(stats, {
      ...start,
      contestants: start.contestants.map((c, id) => ({ ...c, ties: ties[id] ?? [] })),
      contacts: [
        { between: [3, 4], noticedBy: [3, 4], position: at, time: HOUR / 2 },
        { between: [1, 2], noticedBy: [], position: at, time: 5 * HOUR },
        { between: [1, 2], noticedBy: [2], position: at, time: DAY + 6 * HOUR },
        { between: [1, 2], noticedBy: [1, 2], position: at, time: 3 * DAY },
      ],
    });
    expect(stats.newContacts).toEqual({ byDay: [0, 2, 0, 0, 0, 0, 0], atStart: 2 });
    expect(stats.repeatContacts).toEqual({ byDay: [0, 0, 0, 2, 0, 0, 0], atStart: 0 });
    expect(stats.oneSided).toEqual({ byDay: [0, 2, 0, 0, 0, 0, 0], atStart: 0 });
    expect(stats.nearMisses).toEqual({ byDay: [2, 0, 0, 0, 0, 0, 0], atStart: 0 });
    expect(stats.friendlyPairs).toBe(1);
    expect(stats.friendlyMeetings).toEqual([30]);
  });

  it('account for everyone in a real run', () => {
    const stats = emptyStats();
    addRun(stats, simulateGame(3));
    const dead = Object.values(stats.deathsByDay).flat().reduce((sum, n) => sum + n, 0);
    expect(dead).toBeLessThanOrEqual(50);
    expect(stats.startedByDay[0]).toBe(50);
    expect(report(stats)).toContain('Alive at end of day');
  }, 30_000);
});
