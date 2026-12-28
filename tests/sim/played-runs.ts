import { expect } from 'vitest';
import { playRun, type PlayedStep, type Policy } from '../../scripts/player.ts';
import { CONFIG, playReplay, recordAction, startReplay } from '../../src/sim/index.ts';
import { playerOf } from './helpers.ts';

const SEEDS = Array.from({ length: 12 }, (_, i) => 20 + i);
/** Replaying costs far more than playing, so only some are. */
const REPLAYED = SEEDS.slice(0, 3);

/**
 * Whole runs with a stand-in for the player: they never get stuck in a fight, never die healthy of
 * one blow, and replay exactly. Each policy has its own test file, so that they run at the same time.
 */
export function checkPlayedRuns(policy: Policy): void {
  let fights = 0;
  for (const seed of SEEDS) {
    const steps: PlayedStep[] = [...playRun(seed, { policy })];
    let inFight = 0;
    for (const { before, after, events } of steps) {
      inFight = after.encounter?.stage === 'fight' ? inFight + 1 : 0;
      if (inFight > CONFIG.fighting.mostTurns) throw new Error(`Seed ${seed}: a fight does not end`);
      if (events.some(({ type }) => type === 'fight-started')) fights++;
      if (!events.some((event) => event.type === 'died' && event.cause === 'killed')) continue;
      const me = playerOf(before);
      const wasHealthy = me.health * 100 >= me.maxHealth * CONFIG.npc.restBelowHealthPercent;
      const blows = events.filter((event) => event.type === 'struck' && event.by === 'them');
      if (wasHealthy) expect(blows.length).toBeGreaterThan(1);
    }
    expect(steps.at(-1)?.after.outcome).not.toBeNull();
    if (!REPLAYED.includes(seed)) continue;
    let replay = startReplay({ commit: 'x', isDirty: false }, seed, {}, (steps[0] as PlayedStep).before);
    for (const { action, after } of steps) replay = recordAction(replay, action, after);
    const playback = playReplay(replay);
    expect(playback.divergence).toBeNull();
    expect(playback.state).toStrictEqual(steps.at(-1)?.after);
  }
  expect(fights).toBeGreaterThan(5);
}
