import { CONFIG, type Contestant, type DeathCause, type FightEnd, type GameState } from '../src/sim/index.ts';

/** Figures over many finished runs. Days count from 1, so each `byDay` list starts with day 1. */
export interface Stats {
  runs: number;
  contestants: number;
  /** Alive at the end of each day. On the last day, just before the collars detonate. */
  aliveByDay: number[];
  deathsByDay: Record<DeathCause, number[]>;
  fightsByDay: number[];
  /** How many fights ended in each way, and after how many rounds. */
  fightEnds: Partial<Record<FightEnd, number>>;
  rounds: Record<string, number>;
  surprises: number;
  /** Alive at the start of each day, to put contacts into proportion. */
  startedByDay: number[];
  /** The first contact between two people. Each contact counts for both. */
  newContacts: Contacts;
  /** Contacts between people who had met before. */
  repeatContacts: Contacts;
  /** Those of either kind where only one of the two noticed. */
  oneSided: Contacts;
  /** People who came close without either noticing. */
  nearMisses: Contacts;
  friendlyPairs: number;
  /** Hours into the run at which each friendly pair that met did so. */
  friendlyMeetings: number[];
}

export interface Contacts {
  /** Without those at the start. */
  byDay: number[];
  /** While everyone is leaving the same building, on day 1. */
  atStart: number;
}

const DAYS = CONFIG.run.days;
const HOUR = CONFIG.time.ticksPerHour;
const DAY = CONFIG.time.hoursPerDay * HOUR;
/** Contacts count as part of the start until this long after the last departure. */
const START_LASTS = HOUR;

const perDay = () => new Array<number>(DAYS).fill(0);

export function emptyStats(): Stats {
  return {
    runs: 0,
    contestants: 0,
    aliveByDay: perDay(),
    deathsByDay: { 'kill-zone': perDay(), hunger: perDay(), detonation: perDay(), killed: perDay(), tampering: perDay(), soldiers: perDay() },
    fightsByDay: perDay(),
    fightEnds: {},
    rounds: {},
    surprises: 0,
    startedByDay: perDay(),
    newContacts: { byDay: perDay(), atStart: 0 },
    repeatContacts: { byDay: perDay(), atStart: 0 },
    oneSided: { byDay: perDay(), atStart: 0 },
    nearMisses: { byDay: perDay(), atStart: 0 },
    friendlyPairs: 0,
    friendlyMeetings: [],
  };
}

const bump = (list: number[], day: number, by = 1) => {
  list[day] = (list[day] ?? 0) + by;
};

/** Add a finished run to the figures. */
export function addRun(stats: Stats, { contestants, contacts, fights }: GameState): void {
  stats.runs++;
  stats.contestants += contestants.length;
  for (const { death } of contestants) {
    // Someone who dies exactly at a dawn dies at the end of the day before, not on the new day.
    const lastDay = death ? Math.ceil(death.time / DAY) - 1 : DAYS;
    const survivesDay = (day: number) => day < lastDay || death?.cause === 'detonation';
    for (let day = 0; day < DAYS; day++) {
      if (day <= lastDay) bump(stats.startedByDay, day);
      if (survivesDay(day)) bump(stats.aliveByDay, day);
    }
    if (death) bump(stats.deathsByDay[death.cause], lastDay);
  }

  for (const { time, end, turns, isSurprise } of fights) {
    bump(stats.fightsByDay, Math.min(DAYS - 1, Math.floor(time / DAY)));
    stats.fightEnds[end] = (stats.fightEnds[end] ?? 0) + 1;
    const rounds = Math.ceil(turns / 2);
    stats.rounds[rounds] = (stats.rounds[rounds] ?? 0) + 1;
    if (isSurprise) stats.surprises++;
  }

  const startEnds = Math.max(...contestants.map(({ departsAt }) => departsAt)) + START_LASTS;
  const met = new Set<string>();
  for (const { between, noticedBy, time } of contacts) {
    const count = (kind: Contacts) => {
      if (time < startEnds) kind.atStart += 2;
      else bump(kind.byDay, Math.min(DAYS - 1, Math.floor(time / DAY)), 2);
    };
    if (noticedBy.length === 0) {
      count(stats.nearMisses);
      continue;
    }
    const pair = between.join();
    count(met.has(pair) ? stats.repeatContacts : stats.newContacts);
    met.add(pair);
    if (noticedBy.length === 1) count(stats.oneSided);
  }

  for (const [a, b] of friendlyPairs(contestants)) {
    stats.friendlyPairs++;
    const first = contacts.find(
      ({ between, noticedBy }) => between[0] === a && between[1] === b && noticedBy.length > 0,
    );
    if (first) stats.friendlyMeetings.push(first.time / HOUR);
  }
}

function friendlyPairs(contestants: readonly Contestant[]): [number, number][] {
  return contestants.flatMap(({ id, ties }) =>
    ties
      .filter((tie) => tie.with > id && tie.kind !== 'ex' && tie.kind !== 'rival')
      .map((tie): [number, number] => [id, tie.with]),
  );
}

/** Lay the figures out as text. */
export function report(stats: Stats): string {
  const { runs, contestants } = stats;
  const row = (label: string, cells: (string | number)[]) =>
    label.padEnd(24) + cells.map((cell) => String(cell).padStart(8)).join('');
  const average = (list: number[], digits = 2) => list.map((n) => (n / runs).toFixed(digits));
  const percent = (part: number, whole: number) =>
    whole === 0 ? '-' : `${((100 * part) / whole).toFixed(1)}%`;
  const sum = (list: number[]) => list.reduce((total, n) => total + n, 0);

  const perPerson = ({ byDay }: Contacts) =>
    byDay.map((n, day) => (n / (stats.startedByDay[day] || 1)).toFixed(2));
  const atStart = ({ atStart }: Contacts) => (atStart / contestants).toFixed(1);
  const hours = [...stats.friendlyMeetings].sort((a, b) => a - b);
  const median = hours[Math.floor(hours.length / 2)];

  return [
    row('Per run, by day', stats.aliveByDay.map((_, day) => day + 1)),
    row('Alive at end of day', average(stats.aliveByDay, 1)),
    ...Object.entries(stats.deathsByDay).map(([cause, days]) => row(`Deaths: ${cause}`, average(days))),
    row('Fights', average(stats.fightsByDay)),
    row('New people met, each', perPerson(stats.newContacts)),
    row('Met again, each', perPerson(stats.repeatContacts)),
    row('Only one noticed, each', perPerson(stats.oneSided)),
    row('Near misses, each', perPerson(stats.nearMisses)),
    '',
    `While leaving the base, each: ${atStart(stats.newContacts)} new people, ${atStart(stats.repeatContacts)} met again, ` +
      `${atStart(stats.nearMisses)} near misses`,
    ...Object.entries(stats.deathsByDay).map(
      ([cause, days]) => `Contestants killed by ${cause}: ${percent(sum(days), contestants)}`,
    ),
    ...reportFights(stats),
    `Friendly pairs that met: ${percent(hours.length, stats.friendlyPairs)}` +
      (median === undefined ? '' : `, half of them within ${median.toFixed(1)} h`),
  ].join('\n');
}

function reportFights({ fightEnds, rounds, surprises }: Stats): string[] {
  const fights = Object.values(rounds).reduce((sum, n) => sum + n, 0);
  if (fights === 0) return ['No fights'];
  const share = (n: number) => `${((100 * n) / fights).toFixed(0)}%`;
  const byLength = Object.entries(rounds).map(([n, times]) => [Number(n), times] as const);
  const mean = byLength.reduce((sum, [n, times]) => sum + n * times, 0) / fights;
  const inRange = (from: number, to: number) =>
    byLength.reduce((sum, [n, times]) => sum + (n >= from && n <= to ? times : 0), 0);
  return [
    `Fights that ended in ${Object.entries(fightEnds).map(([end, n]) => `${end}: ${share(n)}`).join(', ')}`,
    `Rounds per fight: ${mean.toFixed(1)} on average, 1-2 in ${share(inRange(1, 2))}, 3-6 in ${share(inRange(3, 6))}, ` +
      `more in ${share(inRange(7, 99))}. Began with a surprise: ${share(surprises)}`,
  ];
}
