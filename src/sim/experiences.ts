import { hoursToTicks } from './clock.ts';
import { CONFIG } from './config.ts';
import { isFondOf } from './feelings.ts';
import { qualityOf } from './qualities.ts';
import type { ContestantId, EventCategory, Experience, ExperienceKind, LivedModifier, Mind, Modifier, ModifierKind, Ticks } from './types.ts';

/** How what people live through is kept, and changes who they are. */

const { kinds, gives, comforting, changing: RULES } = CONFIG.experiences;

/** How someone came out of an attack or a threat. */
export type ViolenceEnd = 'fought-off' | 'gave-in';

/** `to` is nobody and `how` is `suffered` unless given. `isTogether` is whether companions are around. */
export type Happening = Pick<Experience, 'kind' | 'who' | 'time'> &
  Partial<Pick<Experience, 'to' | 'how'>> & { isTogether?: boolean; end?: ViolenceEnd };

/** Add something to what someone lived through, with what it changes about them. */
export function addExperience(mind: Mind, happening: Happening): Mind {
  const { kind, who, time, to = null, how = 'suffered' } = happening;
  const before = revise(mind, happening);
  const { modifiers, gave, impact } = takesTime(happening)
    ? { ...unchanged(before), gave: 'undecided' as const }
    : changeFrom(before, happening);
  return { ...before, modifiers, experiences: [...before.experiences, { kind, who, to, time, how, gave, impact }] };
}

/** An attack, a chase or a threat is over, and changes them once for each kind and person. */
export function comeThrough(mind: Mind, end: ViolenceEnd, now: Ticks): Mind {
  const settled = new Set<string>();
  let { modifiers } = mind;
  const experiences = mind.experiences.map((one): Experience => {
    if (one.gave !== 'undecided') return one;
    const key = `${one.kind} ${one.who}`;
    if (settled.has(key)) return { ...one, gave: null };
    settled.add(key);
    const change = changeFrom({ ...mind, modifiers }, { ...one, time: now, end });
    modifiers = change.modifiers;
    return { ...one, gave: change.gave, impact: change.impact };
  });
  return settled.size > 0 ? { ...mind, modifiers, experiences } : mind;
}

/** Without adding it to what they lived through. */
export const changedBy = (mind: Mind, event: Happening): Mind => ({ ...mind, modifiers: changeFrom(mind, event).modifiers });

const takesTime = ({ kind }: Happening): boolean => kind === 'attacked' || kind === 'threatened';

interface Change {
  modifiers: readonly Modifier[];
  gave: LivedModifier | null;
  impact: number;
}

const unchanged = ({ modifiers }: Mind): Change => ({ modifiers, gave: null, impact: 0 });

/** The same again strengthens the modifier that it gave before, and makes it last from now on. */
function changeFrom(mind: Mind, event: Happening): Change {
  const { kind, who, time } = event;
  const effect = kinds[kind];
  if (effect.category === null || hasCounted(mind, event)) return unchanged(mind);
  const gave = modifierFrom(mind, effect.category, event);
  const impact = impactOf(mind, effect.category, effect.weight);
  const isSame = (one: Modifier) => isFrom(one, { kind, gave });
  const percent = (mind.modifiers.find(isSame)?.percent ?? 0) + impact;
  if (percent === 0) return unchanged(mind);
  const changed: Modifier = { kind: gave, cause: { type: 'experience', kind, who }, gained: time, until: endOf(mind, effect.category, time), percent };
  return { modifiers: [...mind.modifiers.filter((one) => !isSame(one)), changed], gave, impact };
}

/** How it ended decides which way it changes them, as far as they know. */
function modifierFrom(mind: Mind, category: EventCategory, event: Happening): LivedModifier {
  switch (category) {
    case 'violence-suffered':
      return event.end === 'fought-off' ? 'violence-fought-off' : 'violence-given-in-to';
    case 'violence-seen':
      return event.isTogether ? 'violence-seen-together' : 'violence-seen-alone';
    case 'loss':
      return [...mind.experiences, event].some((one) => tellsWhoKilled(one, victimOf(event))) ? 'loss-blamed' : 'loss-grieved';
    default:
      return category;
  }
}

/** In percent of what the category changes at most. */
function impactOf(mind: Mind, category: EventCategory, weight: number): number {
  const isOfCategory = ({ kind }: Modifier) => gives[category].some((one) => one === kind);
  const before = mind.modifiers.filter(isOfCategory).reduce((sum, { percent }) => sum + percent, 0);
  const steadiness = (qualityOf(mind, 'determinism') * RULES.determinismPercent) / 100;
  const ease = mind.base === 'ordinary' ? (before * RULES.growthPercent) / 100 : 0;
  const impact = (weight * (100 - steadiness) * (100 + ease)) / 10_000;
  return Math.min(Math.round(impact), 100 - before);
}

const endOf = ({ base }: Mind, category: EventCategory, now: Ticks): Ticks | null =>
  base === 'ordinary' || category === 'hardship' ? null : now + hoursToTicks(RULES.lastsHours);

const isFrom = ({ kind, cause }: Modifier, event: { kind: ExperienceKind; gave: ModifierKind | 'undecided' | null }): boolean =>
  kind === event.gave && cause.type === 'experience' && cause.kind === event.kind;

/** Whether these are the same change, perhaps at different strengths. */
export const isSameModifier = (one: Modifier, other: Modifier): boolean =>
  one === other || (other.cause.type === 'experience' && isFrom(one, { kind: other.cause.kind, gave: other.kind }));

// What counts once

const isWatched = ({ kind }: Happening): boolean => kind === 'watched-attack' || kind === 'watched-killing';
const isLoss = ({ kind }: Happening): boolean => kinds[kind].category === 'loss';
const victimOf = ({ kind, who, to }: Happening): ContestantId | null | undefined => (kind === 'death' ? who : to);

const lossBefore = ({ experiences }: Mind, event: Happening): Experience | undefined =>
  experiences.find((one) => isLoss(one) && one.impact > 0 && victimOf(one) === victimOf(event));

/** Losing someone they could not stand is no loss. */
const isNoLoss = (mind: Mind, { kind, who, time }: Happening): boolean =>
  kind === 'death' && (who === null || !isFondOf(mind, who, time));

/** Whether they have been changed by the same fight or the same loss already. The clock stands still during a fight. */
function hasCounted(mind: Mind, event: Happening): boolean {
  if (isWatched(event)) {
    return mind.experiences.some((one) => one.time === event.time && (isWatched(one) || (isLoss(one) && one.impact > 0)));
  }
  return isLoss(event) && (isNoLoss(mind, event) || lossBefore(mind, event) !== undefined);
}

// Earlier changes that no longer hold

/** What happens now can put what changed them before in another light. */
function revise(mind: Mind, event: Happening): Mind {
  if (comforting.includes(event.kind)) return isBlamed(mind, event.who) ? mind : comforted(mind);
  if (!isLoss(event) || isNoLoss(mind, event)) return mind;
  const before = lossBefore(mind, event);
  if (before) return learnsWhoKilled(mind, event) ? takeBack(mind, before) : mind;
  // Whoever loses someone in a fight that they watched is changed by the loss alone.
  const watched = mind.experiences.find((one) => isWatched(one) && one.time === event.time && one.impact > 0);
  return watched ? takeBack(mind, watched) : mind;
}

const tellsWhoKilled = ({ kind, who, to }: Happening, victim: ContestantId | null | undefined): boolean =>
  (kind === 'killed-companion' || kind === 'killed-dear' || kind === 'watched-killing') && who !== null && to === victim;

const learnsWhoKilled = ({ experiences }: Mind, event: Happening): boolean =>
  tellsWhoKilled(event, event.to) && !experiences.some((one) => tellsWhoKilled(one, event.to));

const isBlamed = ({ experiences }: Mind, id: ContestantId | null): boolean =>
  experiences.some((one) => one.who === id && one.to !== null && isLoss(one) && tellsWhoKilled(one, one.to));

function takeBack(mind: Mind, event: Experience): Mind {
  const lessen = (one: Modifier) => (isFrom(one, event) ? { ...one, percent: one.percent - event.impact } : one);
  return {
    ...mind,
    modifiers: mind.modifiers.map(lessen).filter(({ percent }) => percent > 0),
    experiences: mind.experiences.map((one) => (one === event ? { ...one, gave: null, impact: 0 } : one)),
  };
}

/** Those who blamed someone for a loss now grieve instead. */
function comforted(mind: Mind): Mind {
  const blamed = mind.modifiers.filter(({ kind }) => kind === 'loss-blamed');
  if (blamed.length === 0) return mind;
  let modifiers = mind.modifiers.filter((one) => !blamed.includes(one));
  for (const blame of blamed) {
    const grief: Modifier = { ...blame, kind: 'loss-grieved' };
    const percent = grief.percent + (modifiers.find((one) => isSameModifier(one, grief))?.percent ?? 0);
    modifiers = [...modifiers.filter((one) => !isSameModifier(one, grief)), { ...grief, percent }];
  }
  return {
    ...mind,
    modifiers,
    experiences: mind.experiences.map((one) => (one.gave === 'loss-blamed' ? { ...one, gave: 'loss-grieved' } : one)),
  };
}
