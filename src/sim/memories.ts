import { hoursToTicks } from './clock.ts';
import { CONFIG } from './config.ts';
import type { ContestantId, Experience, ExperienceKind, Feeling, Memory, MemoryKind, Mind, Ticks } from './types.ts';

/** What people still remember of all that they lived through, and how strongly. */

const RULES = CONFIG.experiences;

/** How strong a memory still is. 1 is something that has just happened once. */
export const strengthOf = ({ kind, time, count }: Memory, now: Ticks): number =>
  count * 0.5 ** ((now - time) / hoursToTicks(RULES.kinds[kind].halfLifeHours));

/** What a memory still does to feelings. */
export function effectOf(memory: Memory, now: Ticks): Feeling {
  const effect = RULES.kinds[memory.kind];
  const strength = strengthOf(memory, now);
  return {
    affection: effect.affection * strength,
    trust: effect.trust * strength,
    fear: effect.fear * strength,
  };
}

/** How much a memory still matters. Deaths change no feelings, but are not forgotten first. */
function weight(memory: Memory, now: Ticks): number {
  if (memory.kind === 'death') return Number.POSITIVE_INFINITY;
  const { affection, trust, fear } = effectOf(memory, now);
  const hope = RULES.kinds[memory.kind].hope * strengthOf(memory, now);
  return Math.abs(affection) + Math.abs(trust) + Math.abs(fear) + Math.abs(hope);
}

const isFelt = (kind: ExperienceKind): kind is MemoryKind => 'halfLifeHours' in RULES.kinds[kind];

/** Memories after one more experience. If there are too many, the one that has faded most is lost. */
function takeIn(memories: readonly Memory[], { kind, who, time }: Experience): readonly Memory[] {
  if (kind === 'fired-after-all') return memories.filter((memory) => memory.kind !== 'saw-empty' || memory.who !== who);
  if (kind === 'knows-alive') return memories.filter((memory) => memory.kind !== 'death' || memory.who !== who);
  if (!isFelt(kind)) return memories;
  const isSame = (memory: Memory) => memory.kind === kind && memory.who === who;
  const count = Math.min(RULES.mostTimes, (memories.find(isSame)?.count ?? 0) + 1);
  const next = [...memories.filter((memory) => !isSame(memory)), { kind, who, time, count }];
  if (next.length <= RULES.most) return next;
  const weights = next.map((memory) => weight(memory, time));
  return next.toSpliced(weights.indexOf(Math.min(...weights)), 1);
}

/** Decisions ask for this all the time, and it takes going through the whole history. */
const cache = new WeakMap<readonly Experience[], readonly Memory[]>();

/** What someone remembers: for each kind and person the last time and how often, the latest last. */
export function memoriesOf({ experiences }: Pick<Mind, 'experiences'>): readonly Memory[] {
  const known = cache.get(experiences);
  if (known) return known;
  const memories = experiences.reduce(takeIn, []);
  cache.set(experiences, memories);
  return memories;
}

// What decisions ask about it. `who` is null for what they went through by themselves.

export const recall = (mind: Mind, kind: MemoryKind, who: ContestantId | null): Memory | undefined =>
  memoriesOf(mind).find((memory) => memory.kind === kind && memory.who === who);

/** Before any other time if they don't remember it. */
export const lastTime = (mind: Mind, kind: MemoryKind, who: ContestantId | null): Ticks =>
  recall(mind, kind, who)?.time ?? Number.NEGATIVE_INFINITY;

/** Of every kind, unless some are given. The latest last. */
export const memoriesAbout = (mind: Mind, who: ContestantId | null, kinds?: readonly MemoryKind[]): readonly Memory[] =>
  memoriesOf(mind).filter((memory) => memory.who === who && (!kinds || kinds.includes(memory.kind)));

/** Whoever they are about. The latest last. */
export const memoriesOfKind = (mind: Mind, kinds: readonly MemoryKind[]): readonly Memory[] =>
  memoriesOf(mind).filter(({ kind }) => kinds.includes(kind));

/** Still alive, as far as they know. */
export const isBelievedAlive = (mind: Mind, id: ContestantId): boolean => !recall(mind, 'death', id);

/** They know that this person was alive after the organisers counted them as dead. */
export const isKnownAlive = ({ experiences }: Mind, id: ContestantId): boolean =>
  experiences.some(({ kind, who }) => kind === 'knows-alive' && who === id);

const WRONGS: readonly MemoryKind[] = [
  'attacked', 'attacked-companion', 'killed-companion', 'suspected', 'stole-food', 'threatened', 'robbed-by', 'attacked-dear',
];

/** What someone holds against this person, if anything. */
export const wrongBy = (mind: Mind, id: ContestantId): Memory | undefined => memoriesAbout(mind, id, WRONGS)[0];
