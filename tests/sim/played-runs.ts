import { expect } from 'vitest';
import { playRun, type PlayedStep, type Policy } from '../../scripts/player.ts';
import { CONFIG, playReplay, recordAction, startReplay } from '../../src/sim/index.ts';
import { isGun } from '../../src/sim/items.ts';
import { playerOf } from './helpers.ts';

/** Replaying costs far more than playing, so only some are, most of them in a test file of their own. */
const REPLAYED_APART = [20, 21];
const REPLAYED = [22];

/**
 * Whole runs with a stand-in for the player: they never get stuck in a fight, never die healthy of
 * one blow, and replay exactly. Policies and seeds are spread over several test files, so that they run at the same time.
 */
export function checkPlayedRuns(policy: Policy, from: number, to: number): void {
  let fights = 0;
  for (let seed = from; seed < to; seed++) {
    const steps: PlayedStep[] = [...playRun(seed, { policy })];
    let inFight = 0;
    for (const { before, after, events } of steps) {
      inFight = after.encounter?.stage === 'fight' ? inFight + 1 : 0;
      if (inFight > CONFIG.fighting.mostTurns) throw new Error(`Seed ${seed}: a fight does not end`);
      if (events.some(({ type }) => type === 'fight-started')) fights++;
      if (!events.some((event) => event.type === 'died' && event.cause === 'killed')) continue;
      const me = playerOf(before);
      const blows = events.filter((event) => event.type === 'struck' && event.by === 'them');
      const isByGun = blows.some((event) => event.type === 'struck' && isGun(event.weapon));
      const healthyFrom = isByGun ? CONFIG.fighting.gunMostDamagePercent : CONFIG.npc.restBelowHealthPercent;
      if (me.health * 100 > me.maxHealth * healthyFrom) expect(blows.length).toBeGreaterThan(1);
    }
    expect(steps.at(-1)?.after.outcome).not.toBeNull();
    if (REPLAYED.includes(seed)) checkReplay(seed, steps);
  }
  expect(fights).toBeGreaterThanOrEqual((to - from) / 2);
}

/** The other runs that have to replay exactly. */
export function checkReplays(policy: Policy): void {
  for (const seed of REPLAYED_APART) checkReplay(seed, [...playRun(seed, { policy })]);
}

function checkReplay(seed: number, steps: readonly PlayedStep[]): void {
  let replay = startReplay({ commit: 'x', isDirty: false }, seed, {}, (steps[0] as PlayedStep).before);
  for (const { action, after } of steps) replay = recordAction(replay, action, after);
  const playback = playReplay(replay);
  expect(playback.divergence).toBeNull();
  expect(playback.state).toStrictEqual(steps.at(-1)?.after);
}
