import { isAlive, type Contestant, type Flag, type GameState, type PlayedStep } from '../src/sim/index.ts';
import { answersIn, isEventful, isWalking } from './happenings.ts';

/** Finds the moments of a run that are worth reading. See doc/playtesting.md. */

/** Chosen by looking at 20 runs, so that most runs have few flags or none. */
export const LIMITS = {
  /** Things done in a row without anything happening. A whole walk counts as one. */
  quiet: { doings: 40 },
  /** The health that counts as good, and the most actions from there to death. */
  sudden: { healthPercent: 75, actions: 4 },
  /** So many changes of place among so few places. Going somewhere and back once takes more places than this. */
  stuck: { moves: 30, places: 15 },
} as const;

export const KINDS = {
  crash: 'the game threw an error or rejected an action it had offered',
  quiet: `at least ${LIMITS.quiet.doings} things done in a row and nothing happened (a whole walk counts as one)`,
  repeat: 'the same person gave the same answer again',
  sudden: `died within ${LIMITS.sudden.actions} actions of having ${LIMITS.sudden.healthPercent}% health or more`,
  stuck: `${LIMITS.stuck.moves} moves in a row among at most ${LIMITS.stuck.places} places`,
} as const;
export type Kind = keyof typeof KINDS;

/** A stretch of a run, from one action up to and including another. */
export interface Finding {
  kind: Kind;
  from: number;
  at: number;
  /** How bad it is, to compare findings of one kind. */
  weight: number;
  comment: string;
}

export const findSuspicious = (steps: readonly PlayedStep[]): Finding[] =>
  [...findQuiet(steps), ...findRepeats(steps), ...findSudden(steps), ...findStuck(steps)];

/** In the order of the run, named by kind and number, such as `quiet-2`. */
export function nameFindings(findings: readonly Finding[]): (Finding & Flag)[] {
  const counts = new Map<Kind, number>();
  return [...findings].sort((a, b) => a.at - b.at).map((finding) => {
    const number = (counts.get(finding.kind) ?? 0) + 1;
    counts.set(finding.kind, number);
    return { ...finding, name: `${finding.kind}-${number}` };
  });
}

export function findQuiet(steps: readonly PlayedStep[]): Finding[] {
  // The numbers of the eventful actions, between the start and the end of the run.
  const breaks = [0, ...steps.flatMap((played, i) => (isEventful(played) ? [i + 1] : [])), steps.length + 1];
  return breaks.slice(1).flatMap((next, i): Finding[] => {
    const from = (breaks[i] ?? 0) + 1;
    const at = next - 1;
    const doings = countDoings(steps.slice(from - 1, at));
    if (doings < LIMITS.quiet.doings) return [];
    return [{ kind: 'quiet', from, at, weight: doings, comment: `nothing happened in actions ${from} to ${at}` }];
  });
}

/** A whole walk counts as one. */
const countDoings = (steps: readonly PlayedStep[]): number =>
  steps.filter((played, i) => {
    const previous = steps[i - 1];
    return !(previous && isWalking(previous) && isWalking(played));
  }).length;

export function findRepeats(steps: readonly PlayedStep[]): Finding[] {
  const heard = new Map<string, number[]>();
  return steps.flatMap((played, i) =>
    answersIn(played).flatMap(({ who, text }): Finding[] => {
      const key = `${who} ${text}`;
      const times = [...(heard.get(key) ?? []), i + 1];
      heard.set(key, times);
      const [first, ...again] = times;
      if (first === undefined || again.length === 0) return [];
      const comment = `#${who} said this ${times.length} times, first at action ${first}: "${text}"`;
      return [{ kind: 'repeat', from: first, at: i + 1, weight: times.length, comment }];
    }));
}

const playerIn = (state: GameState): Contestant => state.contestants[state.playerId] as Contestant;

const healthPercent = (state: GameState): number => {
  const { health, maxHealth } = playerIn(state);
  return (100 * health) / maxHealth;
};

export function findSudden(steps: readonly PlayedStep[]): Finding[] {
  const last = steps.at(-1);
  if (!last || isAlive(playerIn(last.after))) return [];
  const cause = playerIn(last.after).death?.cause;
  // Every collar goes off at the end of the last day, and the player has known that from the start.
  if (cause === 'detonation') return [];
  const lastWell = steps.findLastIndex(({ before }) => healthPercent(before) >= LIMITS.sudden.healthPercent);
  const actions = steps.length - lastWell;
  if (lastWell < 0 || actions > LIMITS.sudden.actions) return [];
  const health = Math.round(healthPercent((steps[lastWell] as PlayedStep).before));
  const comment = `died (${cause}) within ${actions} actions of having ${health}% health`;
  return [{ kind: 'sudden', from: lastWell + 1, at: steps.length, weight: LIMITS.sudden.actions - actions, comment }];
}

function placeOf(state: GameState): string {
  const { location, position } = playerIn(state);
  return location ? `${location.place} ${location.room}` : `${position.x},${position.y}`;
}

export function findStuck(steps: readonly PlayedStep[]): Finding[] {
  const arrivals = steps.flatMap(({ before, after }, i) => (placeOf(before) === placeOf(after) ? [] : [{ at: i + 1, place: placeOf(after) }]));
  const stretches: { from: number; at: number }[] = [];
  for (let end = LIMITS.stuck.moves; end <= arrivals.length; end++) {
    const moves = arrivals.slice(end - LIMITS.stuck.moves, end);
    if (new Set(moves.map(({ place }) => place)).size > LIMITS.stuck.places) continue;
    const [from, at] = [moves[0]?.at ?? 0, moves.at(-1)?.at ?? 0];
    const previous = stretches.at(-1);
    if (previous && from <= previous.at) previous.at = at;
    else stretches.push({ from, at });
  }
  return stretches.map(({ from, at }) =>
    ({ kind: 'stuck', from, at, weight: at - from, comment: `back and forth between few places in actions ${from} to ${at}` }));
}
