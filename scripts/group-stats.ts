import { CONFIG, type GameState, type HistoryEntry, type TieKind } from '../src/sim/index.ts';

/** Figures over many finished runs about who travelled together, and how it ended. */

type Bond = TieKind | 'stranger';
/** How two people stopped travelling together. `kept` if they were together to the end. */
type Ending = 'parted' | 'slipped-away' | 'stole-food' | 'lost' | 'died' | 'kept';

const HOUR = CONFIG.time.ticksPerHour;
const DAY = CONFIG.time.hoursPerDay * HOUR;
const DAYS = CONFIG.run.days;
const ENDINGS = ['parted', 'slipped-away', 'stole-food', 'lost', 'died', 'kept'] as const;
const BONDS = ['family', 'partner', 'friend', 'coworker', 'ex', 'rival', 'stranger'] as const;

export interface GroupStats {
  runs: number;
  /** People alive at noon of each day, by the size of their group. Index 0 is for being alone. */
  sizeByDay: number[][];
  pairs: { bond: Bond; hours: number; ending: Ending }[];
  /** Pairs of people with a tie, whether or not they ever travelled together. */
  tied: Partial<Record<Bond, number>>;
  /** How often each thing was decided or happened. */
  entries: Map<HistoryEntry['type'], number>;
  historySize: number;
}

export const emptyGroupStats = (): GroupStats => ({
  runs: 0,
  sizeByDay: Array.from({ length: DAYS }, () => []),
  pairs: [],
  tied: {},
  entries: new Map(),
  historySize: 0,
});

/** Follow the groups of a finished run through its history. */
export function addGroups(stats: GroupStats, { contestants, history, time }: GameState): void {
  stats.runs++;
  stats.historySize += JSON.stringify(history).length;
  const bondBetween = (a: number, b: number): Bond =>
    contestants[a]?.ties.find((tie) => tie.with === b)?.kind ?? 'stranger';
  for (const { id, ties } of contestants) {
    for (const tie of ties) if (tie.with > id) stats.tied[tie.kind] = (stats.tied[tie.kind] ?? 0) + 1;
  }

  let groups: number[][] = [];
  const since = new Map<string, number>();
  const keyOf = (a: number, b: number) => [Math.min(a, b), Math.max(a, b)].join();
  const end = (a: number, b: number, now: number, ending: Ending) => {
    const start = since.get(keyOf(a, b));
    if (start === undefined) return;
    since.delete(keyOf(a, b));
    stats.pairs.push({ bond: bondBetween(a, b), hours: (now - start) / HOUR, ending });
  };
  let day = 0;
  const countUntil = (now: number) => {
    for (; day < DAYS && day * DAY + 6 * HOUR <= now; day++) {
      const noon = day * DAY + 6 * HOUR;
      const sizes = stats.sizeByDay[day] as number[];
      for (const { id, death } of contestants) {
        if (death && death.time <= noon) continue;
        const size = groups.find((members) => members.includes(id))?.length ?? 1;
        sizes[size - 1] = (sizes[size - 1] ?? 0) + 1;
      }
    }
  };

  for (const { who, type, time: now, with: others } of history) {
    countUntil(now - 1);
    stats.entries.set(type, (stats.entries.get(type) ?? 0) + 1);
    if (type === 'joined') {
      const all = new Set([who, ...others]);
      for (const members of groups) if (members.some((id) => all.has(id))) members.forEach((id) => all.add(id));
      const members = [...all];
      groups = [...groups.filter((group) => !group.some((id) => all.has(id))), members];
      for (const a of members) for (const b of members) if (a < b && !since.has(keyOf(a, b))) since.set(keyOf(a, b), now);
    }
    if (isEnding(type)) {
      const group = groups.find((members) => members.includes(who)) ?? [];
      const rest = group.filter((id) => id !== who);
      for (const other of rest) end(who, other, now, type);
      groups = [...groups.filter((members) => members !== group), ...(rest.length > 1 ? [rest] : [])];
    }
  }
  countUntil(time);
  for (const key of [...since.keys()]) {
    const [a, b] = key.split(',').map(Number) as [number, number];
    end(a, b, time, 'kept');
  }
}

const isEnding = (type: HistoryEntry['type']): type is Exclude<Ending, 'kept'> =>
  type !== 'joined' && (ENDINGS as readonly string[]).includes(type);

export function reportGroups({ runs, sizeByDay, pairs, tied, entries, historySize }: GroupStats): string {
  const row = (label: string, cells: (string | number)[]) =>
    label.padEnd(24) + cells.map((cell) => String(cell).padStart(13)).join('');
  const percent = (part: number, whole: number) => (whole ? `${((100 * part) / whole).toFixed(0)}%` : '-');
  const most = Math.max(...sizeByDay.map((sizes) => sizes.length));
  const total = (sizes: number[]) => sizes.reduce((sum, n) => sum + (n ?? 0), 0);
  const lasted = (bond: Bond) => {
    const all = pairs.filter((pair) => pair.bond === bond);
    const hours = all.map((pair) => pair.hours).sort((a, b) => a - b);
    const met = bond === 'stranger' ? '' : `of ${((tied[bond] ?? 0) / runs).toFixed(1)}`;
    return row(bond, [
      `${(all.length / runs).toFixed(2)} ${met}`,
      hours.length ? `${(hours[Math.floor(hours.length / 2)] ?? 0).toFixed(0)} h` : '-',
      ...ENDINGS.map((ending) => percent(all.filter((pair) => pair.ending === ending).length, all.length)),
    ]);
  };
  return [
    row('In a group, by day', sizeByDay.map((_, day) => day + 1)),
    ...Array.from({ length: most }, (_, i) =>
      row(i === 0 ? 'Alone' : `In a group of ${i + 1}`, sizeByDay.map((sizes) => percent(sizes[i] ?? 0, total(sizes)))),
    ),
    '',
    row('Pairs, per run', ['together', 'half last', ...ENDINGS]),
    ...BONDS.map(lasted),
    '',
    'Per run: ' + [...entries].map(([type, n]) => `${type} ${(n / runs).toFixed(1)}`).join(', '),
    `History: ${(historySize / runs / 1000).toFixed(0)} kB per run`,
  ].join('\n');
}
