import { hoursToTicks } from './clock.ts';
import { CONFIG } from './config.ts';
import { isFondOf } from './feelings.ts';
import { qualityOf } from './qualities.ts';
import type { ContestantId, Experience, LivedModifier, Mind, Modifier, Ticks } from './types.ts';

/** How what people live through is kept, and changes who they are. */

const { kinds, changing: RULES } = CONFIG.experiences;

/** `to` is nobody and `how` is `suffered` unless given. */
export type Happening = Pick<Experience, 'kind' | 'who' | 'time'> & Partial<Pick<Experience, 'to' | 'how'>>;

/** Add something to what someone lived through, with what it changes about them. */
export function addExperience(mind: Mind, happening: Happening): Mind {
  const event = { to: null, how: 'suffered', ...happening } as const;
  const before = isLoss(event) && !hasCounted(mind, event) ? withoutWatching(mind, event.time) : mind;
  const after = changedBy(before, event);
  const impact = percentOf(after.modifiers, event) - percentOf(before.modifiers, event);
  return { ...after, experiences: [...before.experiences, { ...event, impact }] };
}

/** The same kind of event strengthens the modifier that it gave before, and makes it last from now on. */
export function changedBy(mind: Mind, event: Happening): Mind {
  const { category } = kinds[event.kind];
  if (category === null || hasCounted(mind, event)) return mind;
  const percent = percentOf(mind.modifiers, event) + impactOf(mind, event);
  if (percent === 0) return mind;
  const { kind, who, time } = event;
  const changed: Modifier = { kind: category, cause: { type: 'experience', kind, who }, gained: time, until: endOf(mind, category, time), percent };
  return { ...mind, modifiers: [...mind.modifiers.filter((one) => !isFrom(one, event)), changed] };
}

/** In percent of what the category changes at most. */
function impactOf(mind: Mind, { kind }: Happening): number {
  const effect = kinds[kind];
  if (effect.category === null) return 0;
  const before = mind.modifiers.filter((one) => one.kind === effect.category).reduce((sum, { percent }) => sum + percent, 0);
  const steadiness = (qualityOf(mind, 'determinism') * RULES.determinismPercent) / 100;
  const ease = mind.base === 'ordinary' ? (before * RULES.growthPercent) / 100 : 0;
  const impact = (effect.weight * (100 - steadiness) * (100 + ease)) / 10_000;
  return Math.min(Math.round(impact), 100 - before);
}

const endOf = ({ base }: Mind, category: LivedModifier, now: Ticks): Ticks | null =>
  base === 'ordinary' || category === 'hardship' ? null : now + hoursToTicks(RULES.lastsHours);

const isFrom = ({ cause }: Modifier, { kind }: Happening): boolean => cause.type === 'experience' && cause.kind === kind;

const percentOf = (modifiers: readonly Modifier[], event: Happening): number =>
  modifiers.find((one) => isFrom(one, event))?.percent ?? 0;

const isWatched = ({ kind }: Happening): boolean => kind === 'watched-attack' || kind === 'watched-killing';
const isLoss = ({ kind }: Happening): boolean => kinds[kind].category === 'loss';
const victimOf = ({ kind, who, to }: Happening): ContestantId | null | undefined => (kind === 'death' ? who : to);

/** Whether they have been changed by the same fight or the same loss already. The clock stands still during a fight. */
function hasCounted(mind: Mind, event: Happening): boolean {
  const { experiences } = mind;
  const isNow = ({ time }: Experience) => time === event.time;
  if (event.kind === 'attacked') return experiences.some((one) => isNow(one) && one.kind === 'attacked' && one.who === event.who);
  if (isWatched(event)) return experiences.some((one) => isNow(one) && (isWatched(one) || (isLoss(one) && one.impact > 0)));
  if (!isLoss(event)) return false;
  // Losing someone they could not stand is no loss.
  if (event.kind === 'death' && (event.who === null || !isFondOf(mind, event.who, event.time))) return true;
  return experiences.some((one) => isLoss(one) && one.impact > 0 && victimOf(one) === victimOf(event));
}

/** Whoever loses someone in a fight that they watched is changed by the loss alone. */
function withoutWatching(mind: Mind, now: Ticks): Mind {
  const watched = mind.experiences.find((one) => isWatched(one) && one.time === now && one.impact > 0);
  if (!watched) return mind;
  const lessen = (one: Modifier) => (isFrom(one, watched) ? { ...one, percent: one.percent - watched.impact } : one);
  return {
    ...mind,
    modifiers: mind.modifiers.map(lessen).filter((one) => !isFrom(one, watched) || one.percent > 0),
    experiences: mind.experiences.map((one) => (one === watched ? { ...one, impact: 0 } : one)),
  };
}
