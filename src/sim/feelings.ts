import { hoursToTicks } from './clock.ts';
import { CONFIG } from './config.ts';
import type { ContestantId, Feeling, Memory, MemoryKind, Mind, Ticks } from './types.ts';

/** How feelings follow from first impressions and from what people remember of each other. */

const NEUTRAL: Feeling = { affection: 0, trust: 0, fear: 0 };

export const firstFeeling = ({ feelings }: Mind, id: ContestantId): Feeling =>
  feelings.find(({ toward }) => toward === id) ?? NEUTRAL;

/** What a memory still does to feelings. */
export function effectOf({ kind, time, count }: Memory, now: Ticks): Feeling {
  const { halfLifeHours, ...effect } = CONFIG.memories.kinds[kind];
  const strength = count * 0.5 ** ((now - time) / hoursToTicks(halfLifeHours));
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

export const isFondOf = (mind: Mind, id: ContestantId, now: Ticks): boolean =>
  feelingToward(mind, id, now).affection >= CONFIG.social.fondFrom;

/** How much a memory still matters. Deaths change no feelings, but are not forgotten first. */
function weight(memory: Memory, now: Ticks): number {
  if (memory.kind === 'death') return Number.POSITIVE_INFINITY;
  const { affection, trust, fear } = effectOf(memory, now);
  return Math.abs(affection) + Math.abs(trust) + Math.abs(fear);
}

/** Add a memory. If there are too many, the one that has faded most is lost. */
export function remember(mind: Mind, kind: MemoryKind, who: ContestantId, now: Ticks): Mind {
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
