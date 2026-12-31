import { CONFIG, type Contestant, type GameState, type Ticks } from '../src/sim/index.ts';
import { fromHardening } from '../src/sim/hardening.ts';

/** Figures over many finished runs about the pace of the killing, and how violence hardens those who are left. */

const DAY = CONFIG.time.hoursPerDay * CONFIG.time.ticksPerHour;

/** As the day ends, added up over all runs. */
interface DayTotals {
  alive: number;
  killings: number;
  hardening: number;
  neverHardened: number;
}

export interface HardeningStats {
  runs: number;
  days: readonly DayTotals[];
}

export const emptyHardeningStats = (): HardeningStats => ({
  runs: 0,
  days: Array.from({ length: CONFIG.run.days }, () => ({ alive: 0, killings: 0, hardening: 0, neverHardened: 0 })),
});

export function addHardening(stats: HardeningStats, { contestants }: GameState): void {
  stats.runs++;
  stats.days.forEach((totals, day) => {
    const end = (day + 1) * DAY;
    totals.killings += contestants.filter(({ death }) => death?.cause === 'killed' && death.time > day * DAY && death.time <= end).length;
    for (const { mind } of contestants.filter((one) => isAliveAt(one, end))) {
      if (!mind) continue;
      const experiences = mind.experiences.filter(({ time }) => time <= end);
      totals.alive++;
      totals.hardening += fromHardening({ ...mind, experiences }, end).points;
      if (experiences.every(({ hardening }) => hardening === 0)) totals.neverHardened++;
    }
  });
}

/** The collars go off as the last day ends, which counts as alive. */
const isAliveAt = ({ death }: Contestant, time: Ticks): boolean => !death || death.time > time || death.cause === 'detonation';

export function reportHardening({ runs, days }: HardeningStats): string {
  const rows = days.map(({ alive, killings, hardening, neverHardened }, day) =>
    [
      `${day + 1}`,
      (alive / runs).toFixed(1),
      (killings / runs).toFixed(1),
      (hardening / Math.max(1, alive)).toFixed(0),
      `${((100 * neverHardened) / Math.max(1, alive)).toFixed(0)}%`,
    ],
  );
  return ['Hardening, as each day ends', ...[['day', 'alive', 'killings', 'mean', 'never'], ...rows].map((row) => row.map((cell) => cell.padStart(9)).join(''))].join('\n');
}
