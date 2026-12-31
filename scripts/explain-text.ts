import { CONFIG, type Contestant, type Feeling, type GameState } from '../src/sim/index.ts';
import { nameOf, type ExplainedFeeling, type Explanation } from './explain.ts';
import { timeLabel } from './replay-report.ts';

/** Lays out why someone is as they are, one line for each experience. */

type Entry = Explanation['history'][number];

const COLUMNS = '  no  when          hardening   hope  affection  trust   fear  what happened';

export function explainText(state: GameState, explained: Explanation): string[] {
  const { history, hardening, hope, feelings } = explained;
  const { lostBelow, foundFrom } = CONFIG.lives.hope;
  return [
    ...introduce(state, explained),
    '',
    'History (hardening: now/once it has sunk in; feelings: towards the first person named)',
    ...(history.length > 0 ? [COLUMNS, ...history.map((entry, i) => entryLine(state, entry, i + 1))] : ['  nothing']),
    '',
    `Hardening ${signed(hardening.now)}, and ${signed(hardening.later)} once all has sunk in`,
    '',
    `Hope ${signed(hope.total)} (lost below ${lostBelow}, found again from ${foundFrom})`,
    `  ${signed(sumOfMemories(history))} memories, as above`,
    ...hope.others.map(({ points, reason }) => `  ${signed(points)} ${describeReason(reason)}`),
    '',
    'Feelings (affection/trust/fear): the player, and whoever they feel strongly about',
    ...feelings.map((feeling) => `  ${feelingLine(state, explained.me, feeling)}`),
  ];
}

function introduce(state: GameState, { me, now, companions }: Explanation): string[] {
  const { goal, traits, value, outlook } = me.mind;
  const { death } = me;
  const by = death?.by === undefined ? '' : ` by ${nameOf(state, death.by)}`;
  return [
    `${nameOf(state, me.id)}${me.isKiller ? ', one of the killers' : ''}, ` +
      (death ? `dead: ${death.cause}${by}, ${timeLabel(now)}. All below is as of then` : `alive, ${timeLabel(now)}`),
    `  character: ${Object.entries(traits).map(([trait, points]) => `${trait} ${points}`).join(', ')}; values ${value}`,
    `  goal: ${goal.kind}${goal.target === null ? '' : ` ${nameOf(state, goal.target)}`}; outlook: ${outlook}`,
    `  companions: ${companions.map((id) => nameOf(state, id)).join(', ') || 'none'}`,
  ];
}

function entryLine(state: GameState, entry: Entry, number: number): string {
  const { recollection } = entry;
  const columns = recollection.type === 'carries' ? [recollection.hope, ...pointsOf(recollection.feeling)] : [0, 0, 0, 0];
  const [hope, affection, trust, fear] = columns.map((points) => (points === 0 ? '.' : signed(points)));
  const hardening = entry.hardening === 0 ? '.' : `${entry.hardeningNow.toFixed(1)}/${entry.hardening}`;
  return [
    String(number).padStart(4),
    timeLabel(entry.time).padEnd(12),
    hardening.padStart(10),
    hope?.padStart(6),
    affection?.padStart(10),
    trust?.padStart(6),
    fear?.padStart(6),
    whatHappened(state, entry),
  ].join(' ');
}

function whatHappened(state: GameState, { kind, who, to, how, recollection }: Entry): string {
  const seen = violenceSeen(state, kind, who, to);
  if (seen !== null) return seen;
  const about = who === null ? '' : `: ${nameOf(state, who)}`;
  const victim = to === null ? '' : `, to ${nameOf(state, to)}`;
  return `${kind}${about}${victim} (${how})${describeRecollection(recollection)}`;
}

/** Null for anything else. */
function violenceSeen(state: GameState, kind: Entry['kind'], who: Entry['who'], to: Entry['to']): string | null {
  const name = (id: Entry['who']) => (id === null ? 'someone' : nameOf(state, id));
  switch (kind) {
    case 'watched-attack':
      return `watched ${name(who)} attack ${name(to)}`;
    case 'watched-killing':
      return `watched ${name(who)} kill ${name(to)}`;
    case 'found-companion-killed':
      return `found the body of their companion ${name(to)}, who had been killed`;
    case 'found-body':
      return `found the body of ${name(to)}, who had been killed`;
    default:
      return null;
  }
}

function describeRecollection(recollection: Entry['recollection']): string {
  switch (recollection.type) {
    case 'carries':
      return recollection.count > 1 ? ` [counts ${recollection.count} times]` : '';
    case 'merged':
      return ` [counted in ${recollection.into + 1}]`;
    case 'forgotten':
      return ' [forgotten]';
    case 'unfelt':
      return '';
  }
}

function describeReason(reason: Explanation['hope']['others'][number]['reason']): string {
  switch (reason.type) {
    case 'trait':
      return `character: ${reason.trait}`;
    case 'need':
      return reason.need;
    case 'situation':
      return reason.situation;
    default:
      return reason.type;
  }
}

function feelingLine(state: GameState, { ties }: Contestant, { toward, first, memories, limit, total }: ExplainedFeeling): string {
  const tie = ties.find((one) => one.with === toward);
  const parts = [`${triple(first)} at first${tie ? ` (${tie.kind})` : ''}`, `${triple(memories)} memories`];
  if (pointsOf(limit).some((points) => Math.abs(points) >= 0.05)) parts.push(`${triple(limit)} from the limits`);
  return `${nameOf(state, toward)}: ${triple(total)} = ${parts.join(', ')}`;
}

const sumOfMemories = (history: readonly Entry[]): number =>
  history.reduce((sum, { recollection }) => sum + (recollection.type === 'carries' ? recollection.hope : 0), 0);

const pointsOf = ({ affection, trust, fear }: Feeling): number[] => [affection, trust, fear];
const triple = (feeling: Feeling): string => pointsOf(feeling).map(signed).join('/');

function signed(points: number): string {
  const text = points.toFixed(1);
  if (Number(text) === 0) return '0.0';
  return points > 0 ? `+${text}` : text;
}
