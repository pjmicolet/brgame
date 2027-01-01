import { CONFIG } from './config.ts';
import type { ContestantId, Mind, Reason, Situation, Trait } from './types.ts';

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
  const score = factors.reduce((sum, { points }) => sum + points, 0);
  const isYes = score >= threshold;
  return { score, isYes, reasons: reasonsFor(factors, isYes) };
}

function reasonsFor(factors: readonly Factor[], isYes: boolean): Reason[] {
  const { reasons, minorReasonPercent } = CONFIG.social;
  const speaking = factors
    .filter(({ points }) => (isYes ? points > 0 : points < 0))
    .sort((a, b) => Math.abs(b.points) - Math.abs(a.points));
  const heaviest = Math.abs(speaking[0]?.points ?? 0);
  return speaking
    .slice(0, reasons)
    .filter(({ points }) => Math.abs(points) * 100 >= heaviest * minorReasonPercent)
    .map(({ reason }) => reason);
}

export const because = (situation: Situation, about: ContestantId | null = null): Reason =>
  ({ type: 'situation', situation, about });

/** From 0 to 100, where 50 is ordinary. */
export const traitOf = ({ traits }: Pick<Mind, 'traits'>, trait: Trait): number => traits[trait];

/** Points for how far a trait is from ordinary: for a high one, or against a low one. */
export function fromTrait(mind: Pick<Mind, 'traits'>, trait: Trait, percent: number): Factor {
  const level = traitOf(mind, trait);
  return { points: ((level - 50) * percent) / 100, reason: { type: 'trait', trait, isHigh: level >= 50 } };
}

export const refusesToKill = ({ value }: Pick<Mind, 'value'>): boolean => value === 'no-killing';

/** The reason to record for what someone does, or won't do, because they refuse to kill. */
export const REFUSES_TO_KILL: Reason = { type: 'value', value: 'no-killing' };
