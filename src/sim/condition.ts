import { clockAt, hoursToTicks } from './clock.ts';
import { CONFIG } from './config.ts';
import type { Contestant, Ticks } from './types.ts';

/** How being hurt, tired or hungry affects a contestant. Shares run from 0 (fine) to 1 (worst). */

const toShare = (value: number): number => Math.min(1, Math.max(0, value));

export function isAlive(contestant: Contestant): boolean {
  return contestant.health > 0;
}

/** Whether the organisers took them for dead in this time, from `since` until just before `until`. An open collar tells them so. */
export function isCountedDead({ death, collarOpenedAt }: Contestant, since: Ticks, until: Ticks): boolean {
  const at = collarOpenedAt ?? death?.time;
  return at !== undefined && at >= since && at < until;
}

/** Out of the base, and so able to act and be met. */
export function hasDeparted({ departsAt }: Contestant, time: Ticks): boolean {
  return departsAt <= time;
}

/** Rises from 0 after a normal day awake to 1 at the point of collapse. */
export function tiredness({ fatigue }: Contestant): number {
  const { tiredAfterHours, exhaustedAfterHours } = CONFIG.sleep;
  const start = hoursToTicks(tiredAfterHours);
  return toShare((fatigue - start) / (hoursToTicks(exhaustedAfterHours) - start));
}

type TirednessWarning = (typeof CONFIG.sleep.warnings)[number]['level'];

/** The most urgent level of tiredness that they got to between `was` and `is`, or null if they passed none. */
export function newTirednessWarning(was: Contestant, is: Contestant): TirednessWarning | null {
  const reached = CONFIG.sleep.warnings.find(({ from }) => tiredness(is) >= from);
  return reached && tiredness(was) < reached.from ? reached.level : null;
}

/** Tired enough to collapse. This happens as soon as they finish what they are doing. */
export function isExhausted({ fatigue }: Contestant): boolean {
  return fatigue >= hoursToTicks(CONFIG.sleep.exhaustedAfterHours);
}

/** How much an hour of sleep or rest does for them, as a multiple of the usual. */
export const recoveryRate = ({ isKiller }: Contestant): number => (isKiller ? CONFIG.killers.recovery : 1);

/** Whole hours of sleep that do at least as much for them as `usualHours` do for most people. */
export const sleepNeeded = (contestant: Contestant, usualHours: number): number => Math.ceil(usualHours / recoveryRate(contestant));

/** 0 when completely full, 1 when hunger has started to cost health. */
export function hunger({ nourishedUntil }: Contestant, time: Ticks): number {
  return toShare(1 - (nourishedUntil - time) / hoursToTicks(CONFIG.hunger.fullHours));
}

/** Losing health to hunger. Rest does not heal until they eat. */
export function isStarving({ nourishedUntil }: Contestant, time: Ticks): boolean {
  return time >= nourishedUntil;
}

/** When hunger next costs a point of health, strictly after `time`. */
export function nextHungerLoss({ nourishedUntil }: Contestant, time: Ticks): Ticks {
  const interval = hoursToTicks(CONFIG.hunger.hoursPerHealthLost);
  const losses = Math.floor(Math.max(0, time - nourishedUntil) / interval);
  return nourishedUntil + (losses + 1) * interval;
}

/** How many points of health hunger costs after `from`, up to and including `to`. */
export function hungerLosses({ nourishedUntil }: Contestant, from: Ticks, to: Ticks): number {
  const interval = hoursToTicks(CONFIG.hunger.hoursPerHealthLost);
  const until = (time: Ticks) => Math.floor(Math.max(0, time - nourishedUntil) / interval);
  return until(to) - until(from);
}

/**
 * How well someone notices things, in percent. 100 is a rested contestant with average Survival
 * in daylight. It scales the odds and range of anything that depends on noticing.
 */
export function perception(contestant: Contestant, time: Ticks): number {
  const { basePercent, percentPerSurvival, tiredLossPercent, nightLossPercent } = CONFIG.perception;
  const skill = basePercent + percentPerSurvival * contestant.stats.survival;
  const alertness = 100 - tiredLossPercent * tiredness(contestant);
  const light = 100 - (clockAt(time).isNight ? nightLossPercent : 0);
  return Math.round((skill * alertness * light) / 10_000);
}

/** Share of extra time that injury adds to everything, sleep included. */
export function injurySlowdown({ health, maxHealth }: Contestant): number {
  const { slowestHealthPercent } = CONFIG.injury;
  return toShare(((maxHealth - health) * 100) / (maxHealth * (100 - slowestHealthPercent)));
}

/** Share of extra time for anything done awake. Together, injury and tiredness at most double it. */
export function slowdown(contestant: Contestant): number {
  const tired = (tiredness(contestant) * CONFIG.sleep.tiredSlowdownPercent) / 100;
  return toShare(injurySlowdown(contestant) + tired);
}
