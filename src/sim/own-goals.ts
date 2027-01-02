import { CONFIG } from './config.ts';
import type { Weighed } from './config/own-goals.ts';
import type { Factor } from './judge.ts';
import type { ContestantId, Goal, GoalKind, Mind, Reason } from './types.ts';

/** What someone's own goal means for what they do. Killers and the joker have none. */

type Driven = Pick<Mind, 'goal'>;

/** The strength for which the numbers in the config are meant. */
const ORDINARY = 50;

export const wants = ({ goal }: Driven, kind: GoalKind): boolean => goal?.kind === kind;

export const isForHome = ({ goal }: Driven): boolean => goal?.why === 'home';

/** Whether they live for someone else, and do not drop that for a quarrel or a debt. */
export const isDevoted = (mind: Driven): boolean => wants(mind, 'find') || isForHome(mind);

export const targetOf = ({ goal }: Driven): ContestantId | null => goal?.target ?? null;

export const needsTarget = (kind: GoalKind): boolean => CONFIG.ownGoals.kinds[kind].target !== undefined;

export const goalReason = ({ kind, target, why }: Goal): Reason => ({ type: 'goal', goal: kind, target, why });

/** What their goal adds to a decision about these people, if anything. */
export function fromGoal({ goal }: Driven, what: Weighed, about: readonly ContestantId[] = []): Factor[] {
  if (!goal) return [];
  const { points, target } = CONFIG.ownGoals.kinds[goal.kind];
  const isAboutThem = goal.target !== null && about.includes(goal.target);
  const own = (isAboutThem ? target?.[what] : undefined) ?? points[what] ?? 0;
  const added = own + (CONFIG.ownGoals.reasons[goal.why][what] ?? 0);
  return added === 0 ? [] : [{ points: scaled(goal, added), reason: goalReason(goal) }];
}

/** How much of the pressure of time their goal lets in, in percent. */
export const pressurePercentOf = ({ goal }: Driven): number =>
  goal ? 100 + scaled(goal, CONFIG.ownGoals.kinds[goal.kind].pressurePercent - 100) : 100;

export const foodWantedFor = ({ goal }: Driven): number =>
  goal ? Math.round(scaled(goal, CONFIG.ownGoals.kinds[goal.kind].foodWanted)) : 0;

const scaled = ({ strength }: Goal, number: number): number => (number * strength) / ORDINARY;
