import { CONFIG } from './config.ts';
import { qualityOf, refusesToKill } from './qualities.ts';
import type { ContestantId, Mind, Quality, Reason, Situation, Trait, Value } from './types.ts';

/**
 * How NPCs weigh things. Every decision adds up points for and against, each with the reason
 * behind it. The heaviest reasons on the winning side are the ones that are recorded, so the
 * record always says what really tipped it.
 */

export interface Factor {
  points: number;
  reason: Reason;
}

export interface Verdict {
  score: number;
  isYes: boolean;
  /** What spoke for the verdict, heaviest first. */
  reasons: readonly Reason[];
}

/** Yes if the points add up to at least `threshold`. */
export function judge(factors: readonly Factor[], threshold = 0): Verdict {
  const score = sumOf(factors);
  const isYes = score >= threshold;
  return { score, isYes, reasons: reasonsFor(factors, isYes) };
}

function reasonsFor(factors: readonly Factor[], isYes: boolean): Reason[] {
  const { reasons, minorReasonPercent } = CONFIG.social;
  const speaking = mergeTraits(factors)
    .filter(({ points }) => (isYes ? points > 0 : points < 0))
    .sort((a, b) => Math.abs(b.points) - Math.abs(a.points));
  const heaviest = Math.abs(speaking[0]?.points ?? 0);
  return speaking
    .slice(0, reasons)
    .filter(({ points }) => Math.abs(points) * 100 >= heaviest * minorReasonPercent)
    .map(({ reason }) => reason);
}

/** A decision may read a trait twice, and gives it as one reason. */
function mergeTraits(factors: readonly Factor[]): Factor[] {
  const merged: Factor[] = [];
  for (const factor of factors) {
    const { reason, points } = factor;
    const same = merged.findIndex(
      ({ reason: other }) =>
        reason.type === 'trait' && other.type === 'trait' && other.trait === reason.trait && other.isHigh === reason.isHigh,
    );
    const earlier = merged[same];
    if (earlier) merged[same] = { reason, points: earlier.points + points };
    else merged.push(factor);
  }
  return merged;
}

export const because = (situation: Situation, about: ContestantId | null = null): Reason =>
  ({ type: 'situation', situation, about });

/** Points for how far a trait is from ordinary: for a high one, or against a low one. */
export function fromTrait(mind: Pick<Mind, 'traits' | 'modifiers'>, trait: Quality, percent: number): Factor {
  const level = qualityOf(mind, trait);
  return { points: ((level - 50) * percent) / 100, reason: { type: 'trait', trait, isHigh: level >= 50 } };
}

const TRAITS = ['empathy', 'aggression', 'determinism', 'temptation'] as const satisfies readonly Trait[];

type TraitRules = Readonly<Partial<Record<`${Trait}Percent`, number>>>;

/** For each trait that the rules give a percentage, such as `empathyPercent`. */
export const fromTraits = (mind: Pick<Mind, 'traits' | 'modifiers'>, rules: TraitRules): Factor[] =>
  TRAITS.flatMap((trait) => {
    const percent = rules[`${trait}Percent`];
    return percent === undefined ? [] : [fromTrait(mind, trait, percent)];
  });

export const sumOf = (factors: readonly Factor[]): number => factors.reduce((sum, { points }) => sum + points, 0);

/** The reason to record for what someone does, or won't do, because they refuse to kill. */
export const REFUSES_TO_KILL: Reason = { type: 'refuses-to-kill' };

interface ValueRules {
  values: Readonly<Record<Value, number>>;
  /** Counts in place of their value for those who refuse to kill. */
  refusesToKill?: number;
}

export function fromValue(mind: Pick<Mind, 'value' | 'base' | 'modifiers'>, rules: ValueRules): Factor {
  const { value } = mind;
  if (rules.refusesToKill !== undefined && refusesToKill(mind)) return { points: rules.refusesToKill, reason: REFUSES_TO_KILL };
  return { points: rules.values[value], reason: { type: 'value', value } };
}
