import { startOfDay } from './clock.ts';
import { CONFIG } from './config.ts';
import { effectOf, memoriesAbout, memoriesOfKind, recall, strengthOf } from './memories.ts';
import type { ContestantId, Feeling, Memory, MemoryKind, Mind, Ticks } from './types.ts';

/** How feelings follow from first impressions and from what people remember of each other. */

const NEUTRAL: Feeling = { affection: 0, trust: 0, fear: 0 };

export const firstFeeling = ({ feelings }: Mind, id: ContestantId): Feeling =>
  feelings.find(({ toward }) => toward === id) ?? NEUTRAL;

/** How strong the memory of what someone did still is, and 0 if they did not. */
export function memoryStrength(mind: Mind, kind: MemoryKind, id: ContestantId, now: Ticks): number {
  const memory = recall(mind, kind, id);
  return memory ? strengthOf(memory, now) : 0;
}

const clamp = (value: number, least: number): number => Math.min(100, Math.max(least, value));

export function feelingToward(mind: Mind, id: ContestantId, now: Ticks): Feeling {
  const { ...sum } = firstFeeling(mind, id);
  for (const memory of memoriesAbout(mind, id)) {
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
  recall(mind, 'suspected', id) !== undefined;

export const isFondOf = (mind: Mind, id: ContestantId, now: Ticks): boolean =>
  feelingToward(mind, id, now).affection >= CONFIG.social.fondFrom;

/** Of someone they cared about. */
export const recentDeath = (mind: Mind, now: number) =>
  memoriesOfKind(mind, ['death']).findLast(
    ({ who, time }) => now - time <= startOfDay(2) && who !== null && isFondOf(mind, who, now),
  );

/** What they hold against someone most, if anything. */
export function worstMemory(mind: Mind, id: ContestantId, now: Ticks): Memory | null {
  const cost = (memory: Memory) => effectOf(memory, now).affection;
  const [worst] = memoriesAbout(mind, id).toSorted((a, b) => cost(a) - cost(b));
  return worst && cost(worst) < 0 ? worst : null;
}

/** What makes them fear someone most, if anything that happened does. */
export function scariestMemory(mind: Mind, id: ContestantId, now: Ticks): Memory | null {
  const fear = (memory: Memory) => effectOf(memory, now).fear;
  const [worst] = memoriesAbout(mind, id).toSorted((a, b) => fear(b) - fear(a));
  return worst && fear(worst) > 0 ? worst : null;
}

/** Form a first impression of someone, if they have none yet. */
export function getToKnow(mind: Mind, id: ContestantId, impression: () => Feeling): Mind {
  if (mind.feelings.some(({ toward }) => toward === id)) return mind;
  return { ...mind, feelings: [...mind.feelings, { toward: id, ...impression() }] };
}
