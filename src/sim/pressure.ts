import { clockAt } from './clock.ts';
import { CONFIG } from './config.ts';
import type { Ticks } from './types.ts';

/** How desperate the time that is left makes everyone: from 0 on day 1 to 1 on the last day. */
export const pressureAt = (now: Ticks): number => (clockAt(now).day - 1) / (CONFIG.run.days - 1);

/** The entry for this moment in a table that runs in even steps from no pressure to all of it. */
export const byPressureAt = (now: Ticks, table: readonly number[]): number =>
  table[Math.round(pressureAt(now) * (table.length - 1))] ?? 0;

/** For words that name days. */
export const firstDayWith = (pressure: number): number => Math.ceil(pressure * (CONFIG.run.days - 1)) + 1;
