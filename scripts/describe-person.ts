import { CONFIG, type ContestantId, type GameState, type Goal, type GoalReason, type HistoryEntry, type Mind, type Reason } from '../src/sim/index.ts';
import { required } from '../src/sim/assert.ts';
import { qualityOf, refusesToKill } from '../src/sim/qualities.ts';
import { findPerson, nameOf } from './explain.ts';
import { timeLabel } from './replay-report.ts';

/** Who someone is, what made them so and what they have done and been through, one line for each. */

type Modifier = Mind['modifiers'][number];
type Quality = Parameters<typeof qualityOf>[1];

const TRAITS = ['empathy', 'aggression', 'determinism', 'temptation'] as const;

/** `asked` is `all`, or as for `findPerson`. Throws if it fits nobody. */
export function describePeople(state: GameState, asked: string): string[] {
  if (asked === 'all') {
    return state.contestants.filter(({ mind }) => mind !== null).flatMap(({ id }) => [...describePerson(state, id), '']);
  }
  const found = findPerson(state, asked);
  if (!found.ok) throw new Error(found.error);
  return describePerson(state, found.person.id);
}

/** Not for the player, who has no mind. */
export function describePerson(state: GameState, id: ContestantId): string[] {
  const mind = required(state.contestants[id]?.mind, 'Only someone with a mind can be described');
  const history = state.history.filter(({ who }) => who === id);
  return [
    describeFate(state, id),
    `  base: ${mind.base}${refusesToKill(mind) ? ', refuses to kill' : ''}`,
    `  traits: ${TRAITS.map((trait) => describeQuality(mind, trait)).join(', ')}`,
    `  ${describeQuality(mind, 'honesty')}`,
    ...section('modifiers', mind.modifiers.map((modifier) => describeModifier(state, mind, modifier))),
    `  goal: ${mind.goal ? describeGoal(state, mind.goal) : 'none'}; value: ${mind.value}; outlook: ${mind.outlook}`,
    ...section('history', history.map((entry) => describeEntry(state, entry))),
  ];
}

const section = (title: string, lines: readonly string[]): string[] =>
  lines.length === 0 ? [`  ${title}: none`] : [`  ${title}:`, ...lines.map((line) => `    ${line}`)];

function describeFate(state: GameState, id: ContestantId): string {
  const { death, isKiller } = required(state.contestants[id], 'They are in the run');
  const who = `${nameOf(state, id)}${isKiller ? ', one of the killers' : ''}`;
  if (!death) return `${who}, alive, ${timeLabel(state.time)}`;
  const by = death.by === undefined ? '' : ` by ${nameOf(state, death.by)}`;
  return `${who}, dead: ${death.cause}${by}, ${timeLabel(death.time)}. All below is as of then`;
}

function describeQuality(mind: Mind, quality: Quality): string {
  const before = qualityOf({ ...mind, modifiers: [] }, quality);
  const now = qualityOf(mind, quality);
  return `${quality} ${before === now ? now : `${before} -> ${now}`}`;
}

function describeModifier(state: GameState, { past }: Mind, { kind, percent, cause, gained, until }: Modifier): string {
  const rule = CONFIG.modifiers.kinds[kind];
  const changes = Object.entries(rule.changes).map(([quality, change]) => `${quality} ${signed((change * percent) / 100)}`);
  if (rule.refusesToKill) changes.push('refuses to kill');
  const why = cause.type === 'past' ? `${cause.told}: ${past[cause.told]}` : `${describeCause(state, cause)}, ${timeLabel(gained)}`;
  return `${kind}: ${changes.join(', ')} (${why})${until === null ? '' : `, until ${timeLabel(until)}`}`;
}

function describeCause(state: GameState, cause: Modifier['cause']): string {
  if (cause.type === 'past') return cause.told;
  return `${cause.kind}${cause.who === null ? '' : ` ${nameOf(state, cause.who)}`}`;
}

const describeGoal = (state: GameState, { kind, target, why, strength }: Goal): string =>
  `${kind}${target === null ? '' : ` ${nameOf(state, target)}`}${describeWhy(why)}, strength ${strength}`;

const describeWhy = (why: GoalReason): string => (why === 'itself' ? '' : ` for ${why}`);

function describeEntry(state: GameState, entry: HistoryEntry): string {
  const { time, type, reasons, goal, modifier, cause, wrong, outlook, news, visit, item } = entry;
  const details = [
    entry.with.map((id) => nameOf(state, id)).join(', '),
    goal && describeGoal(state, goal),
    modifier,
    cause && describeCause(state, cause),
    wrong,
    outlook,
    news,
    visit,
    item,
  ].filter(Boolean);
  const why = reasons.length === 0 ? '' : ` (${reasons.map((reason) => describeReason(state, reason)).join('; ')})`;
  return `${timeLabel(time)} ${type}${details.length === 0 ? '' : `: ${details.join(', ')}`}${why}`;
}

export function describeReason(state: GameState, reason: Reason): string {
  const about = (id: ContestantId | null) => (id === null ? '' : ` ${nameOf(state, id)}`);
  switch (reason.type) {
    case 'trait':
      return `character: ${reason.isHigh ? 'high' : 'low'} ${reason.trait}`;
    case 'value':
      return `value: ${reason.value}`;
    case 'refuses-to-kill':
      return 'refuses to kill';
    case 'goal':
      return `goal: ${reason.goal}${about(reason.target)}${describeWhy(reason.why)}`;
    case 'feeling':
      return `${reason.isHigh ? 'high' : 'low'} ${reason.feeling} towards${about(reason.toward)}`;
    case 'memory':
      return `memory: ${reason.memory}${about(reason.of)}`;
    case 'need':
      return reason.need;
    case 'outlook':
      return `outlook: ${reason.outlook}`;
    case 'situation':
      return `${reason.situation}${about(reason.about)}`;
  }
}

/** Without decimals that say nothing. */
function signed(points: number): string {
  const rounded = Number(points.toFixed(1));
  return rounded > 0 ? `+${rounded}` : String(rounded);
}
