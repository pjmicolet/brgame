import { CONFIG, type GameState, type HistoryEntry } from '../src/sim/index.ts';

/** Figures over many finished runs about revenge: who took it up and why, and how it ended. */

const HOUR = CONFIG.time.ticksPerHour;
const DAY = CONFIG.time.hoursPerDay * HOUR;

interface Hunt {
  wrong: string;
  tookUpAt: number;
  setOutAt: number | null;
  /** The other was still alive when they set out. */
  wasAlive: boolean;
  foundAt: number | null;
  asked: number;
  leads: number;
  ending: string;
  endedAt: number;
}

export interface RevengeStats {
  runs: number;
  hunts: Hunt[];
}

export const emptyRevengeStats = (): RevengeStats => ({ runs: 0, hunts: [] });

/** Why it ended, in a word. */
function endingOf({ type, reasons }: HistoryEntry, { contestants }: GameState, who: number, target: number): string {
  const [reason] = reasons;
  const why = reason?.type === 'situation' ? reason.situation : reason?.type === 'memory' ? reason.memory : (reason?.type ?? '?');
  if (type === 'settled-score' && why === 'death') return contestants[target]?.death?.by === who ? 'killed them' : 'died otherwise';
  return type === 'settled-score' ? `settled: ${why}` : `gave up: ${why}`;
}

export function addRevenge(stats: RevengeStats, run: GameState): void {
  stats.runs++;
  const open = new Map<number, Hunt & { target: number }>();
  const close = (who: number, ending: string, time: number) => {
    const hunt = open.get(who);
    if (!hunt) return;
    open.delete(who);
    stats.hunts.push({ ...hunt, ending, endedAt: time });
  };
  const deathOf = (id: number) => run.contestants[id]?.death ?? null;
  const settle = (who: number, { target }: { target: number }) => {
    const [mine, theirs] = [deathOf(who), deathOf(target)];
    if (theirs?.by === who && (!mine || theirs.time <= mine.time)) close(who, 'killed them', theirs.time);
    else if (mine) close(who, mine.by === target ? 'killed by them' : `died: ${mine.cause}`, mine.time);
    else close(who, 'still open', run.time);
  };
  for (const entry of run.history) {
    const { who, type, time, with: others } = entry;
    const [target] = others;
    const hunt = open.get(who);
    if (type === 'took-up-revenge') {
      close(who, 'a graver wrong', time);
      open.set(who, { target: target as number, wrong: entry.wrong ?? '?', tookUpAt: time, setOutAt: null, wasAlive: false, foundAt: null, asked: 0, leads: 0, ending: '', endedAt: 0 });
    } else if (!hunt) continue;
    else if (type === 'set-out') {
      hunt.setOutAt ??= time;
      hunt.wasAlive ||= (deathOf(hunt.target)?.time ?? Number.POSITIVE_INFINITY) > time;
    } else if (type === 'found-target') hunt.foundAt ??= time;
    else if (type === 'asked-about') hunt.asked++;
    else if (type === 'got-lead') hunt.leads++;
    else if (type === 'settled-score' || type === 'gave-up-revenge') close(who, endingOf(entry, run, who, hunt.target), time);
  }
  for (const [who, hunt] of [...open]) settle(who, hunt);
}

const count = (values: readonly string[]): [string, number][] => {
  const counts = new Map<string, number>();
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1]);
};

const median = (values: readonly number[]): string => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted.length === 0 ? '-' : `${(sorted[Math.floor(sorted.length / 2)] as number).toFixed(1)} h`;
};

export function reportRevenge({ runs, hunts }: RevengeStats): string {
  const perRun = (n: number) => (n / runs).toFixed(2);
  const out = hunts.filter(({ setOutAt }) => setOutAt !== null);
  const alive = out.filter(({ wasAlive }) => wasAlive);
  const found = alive.filter(({ foundAt }) => foundAt !== null);
  const list = (values: readonly string[]) => count(values).map(([value, n]) => `  ${value.padEnd(34)}${perRun(n)}`);
  const between = (from: 'tookUpAt' | 'setOutAt', to: 'setOutAt' | 'foundAt', some: readonly Hunt[]) =>
    median(some.flatMap((hunt) => (hunt[from] === null || hunt[to] === null ? [] : [((hunt[to] as number) - (hunt[from] as number)) / HOUR])));
  return [
    `Revenge taken up per run   ${perRun(hunts.length)}, because of`,
    ...list(hunts.map(({ wrong }) => wrong)),
    `On day                     ${count(hunts.map(({ tookUpAt }) => String(1 + Math.floor(tookUpAt / DAY)))).sort().map(([day, n]) => `${day}: ${perRun(n)}`).join('  ')}`,
    `Set out per run            ${perRun(out.length)}, after ${between('tookUpAt', 'setOutAt', out)}`,
    `After someone still alive  ${perRun(alive.length)}`,
    `Found                      ${perRun(found.length)} (${((100 * found.length) / (alive.length || 1)).toFixed(0)}%), after ${between('setOutAt', 'foundAt', found)}`,
    `Asked, and got a lead      ${perRun(out.reduce((sum, { asked }) => sum + asked, 0))}, ${perRun(out.reduce((sum, { leads }) => sum + leads, 0))}`,
    'How it ended, for all',
    ...list(hunts.map(({ ending }) => ending)),
    'How it ended, once they had set out after someone alive',
    ...list(alive.map(({ ending }) => ending)),
  ].join('\n');
}
