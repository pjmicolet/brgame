import { hoursToTicks, startOfDay } from './clock.ts';
import { CONFIG } from './config.ts';
import type { ContestantId, Feeling, Memory, MemoryKind, Mind, Ticks } from './types.ts';

/** How feelings follow from first impressions and from what people remember of each other. */

const NEUTRAL: Feeling = { affection: 0, trust: 0, fear: 0 };

export const firstFeeling = ({ feelings }: Mind, id: ContestantId): Feeling =>
  feelings.find(({ toward }) => toward === id) ?? NEUTRAL;

/** How strong a memory still is. 1 is something that has just happened once. */
export const strengthOf = ({ kind, time, count }: Memory, now: Ticks): number =>
  count * 0.5 ** ((now - time) / hoursToTicks(CONFIG.memories.kinds[kind].halfLifeHours));

/** The same for what someone did, and 0 if they did not. */
export function memoryStrength({ memories }: Mind, kind: MemoryKind, id: ContestantId, now: Ticks): number {
  const memory = memories.find((one) => one.kind === kind && one.who === id);
  return memory ? strengthOf(memory, now) : 0;
}

/** What a memory still does to feelings. */
export function effectOf(memory: Memory, now: Ticks): Feeling {
  const effect = CONFIG.memories.kinds[memory.kind];
  const strength = strengthOf(memory, now);
  return {
    affection: effect.affection * strength,
    trust: effect.trust * strength,
    fear: effect.fear * strength,
  };
}

const clamp = (value: number, least: number): number => Math.min(100, Math.max(least, value));

export function feelingToward(mind: Mind, id: ContestantId, now: Ticks): Feeling {
  const { ...sum } = firstFeeling(mind, id);
  for (const memory of mind.memories) {
    if (memory.who !== id) continue;
    const { affection, trust, fear } = effectOf(memory, now);
    sum.affection += affection;
    sum.trust += trust;
    sum.fear += fear;
  }
  return {
    affection: clamp(sum.affection, -100),
    trust: clamp(sum.trust, -100),
    fear: clamp(sum.fear, 0),
  };
}

/** Whether they think that someone may have killed a companion of theirs. */
export const suspects = (mind: Mind, id: ContestantId): boolean =>
  mind.memories.some(({ kind, who }) => kind === 'suspected' && who === id);

export const isFondOf = (mind: Mind, id: ContestantId, now: Ticks): boolean =>
  feelingToward(mind, id, now).affection >= CONFIG.social.fondFrom;

/** Of someone they cared about. */
export const recentDeath = (mind: Mind, now: number) =>
  mind.memories.findLast(
    ({ kind, who, time }) =>
      kind === 'death' && now - time <= startOfDay(2) && who !== null && isFondOf(mind, who, now),
  );

/** Still alive, as far as they know. */
export const isBelievedAlive = ({ memories }: Mind, id: ContestantId): boolean =>
  !memories.some(({ kind, who }) => kind === 'death' && who === id);

/** What they hold against someone most, if anything. */
export function worstMemory(mind: Mind, id: ContestantId, now: Ticks): Memory | null {
  const cost = (memory: Memory) => effectOf(memory, now).affection;
  const [worst] = mind.memories.filter(({ who }) => who === id).sort((a, b) => cost(a) - cost(b));
  return worst && cost(worst) < 0 ? worst : null;
}

/** What makes them fear someone most, if anything that happened does. */
export function scariestMemory(mind: Mind, id: ContestantId, now: Ticks): Memory | null {
  const fear = (memory: Memory) => effectOf(memory, now).fear;
  const [worst] = mind.memories.filter(({ who }) => who === id).sort((a, b) => fear(b) - fear(a));
  return worst && fear(worst) > 0 ? worst : null;
}

/** How much a memory still matters. Deaths change no feelings, but are not forgotten first. */
function weight(memory: Memory, now: Ticks): number {
  if (memory.kind === 'death') return Number.POSITIVE_INFINITY;
  const { affection, trust, fear } = effectOf(memory, now);
  const hope = CONFIG.memories.kinds[memory.kind].hope * strengthOf(memory, now);
  return Math.abs(affection) + Math.abs(trust) + Math.abs(fear) + Math.abs(hope);
}

/** Add a memory. If there are too many, the one that has faded most is lost. */
export function remember(mind: Mind, kind: MemoryKind, who: ContestantId | null, now: Ticks): Mind {
  const { most, mostTimes } = CONFIG.memories;
  const isSame = (memory: Memory) => memory.kind === kind && memory.who === who;
  const count = Math.min(mostTimes, (mind.memories.find(isSame)?.count ?? 0) + 1);
  const memories = mind.memories.filter((memory) => !isSame(memory));
  memories.push({ kind, who, time: now, count });
  if (memories.length > most) {
    const weights = memories.map((memory) => weight(memory, now));
    memories.splice(weights.indexOf(Math.min(...weights)), 1);
  }
  return { ...mind, memories };
}

/** Form a first impression of someone, if they have none yet. */
export function getToKnow(mind: Mind, id: ContestantId, impression: () => Feeling): Mind {
  if (mind.feelings.some(({ toward }) => toward === id)) return mind;
  return { ...mind, feelings: [...mind.feelings, { toward: id, ...impression() }] };
}
