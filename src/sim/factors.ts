import { hoursToTicks } from './clock.ts';
import { CONFIG } from './config.ts';
import { firstFeeling } from './feelings.ts';
import { because, type Factor } from './judge.ts';
import { qualityOf, refusesToKill } from './qualities.ts';
import { effectOf, memoriesAbout } from './memories.ts';
import { pressureAt } from './pressure.ts';
import type { Contestant, ContestantId, Feeling, GameState, Mind, Tie } from './types.ts';

/** What NPCs weigh in more than one kind of decision. See judge.ts for how. */

/** An NPC. The player decides for themselves. */
export interface Npc extends Contestant {
  mind: Mind;
}

const RULES = CONFIG.social;

export const npcOf = (state: GameState, id: ContestantId): Npc | null => {
  const contestant = state.contestants[id];
  return contestant?.mind ? (contestant as Npc) : null;
};

export const someone = (state: GameState, id: ContestantId): Contestant => state.contestants[id] as Contestant;

/** How far someone's points for something are from yes, for how ready they are to do it at all. */
export const readiness = (points: number, about: ContestantId): Factor =>
  ({ points, reason: because('no-harm-in-it', about) });

export const isAsleep = ({ activity }: Contestant): boolean => activity?.action.type === 'sleep';
export const foodOf = ({ items }: Contestant): number => items.filter(({ kind }) => kind === 'food').length;

const inPoints = ({ affection, trust, fear }: Feeling): number => {
  const percent = RULES.feelingPercent;
  return (affection * percent.affection + trust * percent.trust + fear * percent.fear) / 100;
};

/** What someone feels about others and remembers of them, as an average over all of them. */
export function fromFeelings({ mind }: Npc, others: readonly Contestant[], now: number): Factor[] {
  const { feelingPercent, fairnessPercent } = RULES;
  return others.flatMap(({ id }): Factor[] => {
    const first = firstFeeling(mind, id);
    const feelings = (['affection', 'trust', 'fear'] as const).map((feeling): Factor => ({
      points: (first[feeling] * feelingPercent[feeling]) / 100 / others.length,
      reason: { type: 'feeling', feeling, isHigh: first[feeling] > 0, toward: id },
    }));
    const memories = memoriesAbout(mind, id)
      .filter(({ kind }) => kind !== 'death')
      .map((memory): Factor => {
        const isUnfair = memory.kind === 'refused-food' || memory.kind === 'stole-food';
        const percent = mind.value === 'fairness' && isUnfair ? fairnessPercent : 100;
        return {
          points: (inPoints(effectOf(memory, now)) * percent) / 100 / others.length,
          reason: { type: 'memory', memory: memory.kind, of: id, time: memory.time },
        };
      });
    return [...feelings, ...memories];
  });
}

/** Only one can live. How much that presses on someone depends on who they are. */
export function fromPressure({ mind }: Npc, now: number): Factor {
  const { from, most } = RULES.pressure;
  const share = Math.max(0, pressureAt(now) - from) / (1 - from);
  return { points: most * share * nervesOf({ mind }), reason: because('days-running-out') };
}

/** How much someone lets time press on them. 1 is ordinary. */
export function nervesOf({ mind }: Pick<Npc, 'mind'>): number {
  const value = valueNerves(mind);
  const goal = RULES.goals[mind.goal.kind].pressurePercent;
  return (value * goal * (150 - qualityOf(mind, 'calm'))) / 1_000_000;
}

function valueNerves(mind: Mind): number {
  const { ownLifePercent, refusesToKillPercent } = RULES.pressure;
  if (refusesToKill(mind)) return refusesToKillPercent;
  return mind.value === 'own-life' ? ownLifePercent : 100;
}

export const isHungry = ({ nourishedUntil }: Contestant, now: number): boolean =>
  nourishedUntil - now <= hoursToTicks(CONFIG.npc.eatWhenHoursLeft);

/** Whether these two are partners or of the same family. */
export const areKin = ({ ties }: Contestant, id: ContestantId): boolean =>
  ties.some((tie) => tie.with === id && (tie.kind === 'family' || tie.kind === 'partner'));

/** Being on their own frightens the timid. */
export function fromTimidity(mind: Mind, percent: number): Factor {
  const points = (Math.max(0, 50 - qualityOf(mind, 'bold')) * percent) / 100;
  return { points, reason: { type: 'trait', trait: 'bold', isHigh: false } };
}

export function fromGoal(
  { mind: { goal } }: Npc,
  others: readonly Contestant[],
  what: 'join' | 'stay' | 'share',
): Factor {
  const { kind, target } = goal;
  const isAboutThem = others.some(({ id }) => id === target);
  const points =
    isAboutThem && (kind === 'protect' || kind === 'score')
      ? RULES.target[kind]
      : RULES.goals[kind][what];
  return { points, reason: { type: 'goal', goal: kind, target } };
}

export function fromFamily(me: Npc, others: readonly Contestant[]): Factor[] {
  if (me.mind.value !== 'family' || !others.some(({ id }) => areKin(me, id))) return [];
  return [{ points: RULES.familyBonus, reason: { type: 'value', value: 'family' } }];
}

/** What was once between them does not go away. */
export function fromBadBlood({ ties }: Npc, others: readonly Contestant[], what: 'join' | 'stay'): Factor[] {
  const isBad = ({ kind, with: id }: Tie) =>
    (kind === 'ex' || kind === 'rival') && others.some((other) => other.id === id);
  const points = RULES.badBlood[what];
  return ties.filter(isBad).map((tie) => ({ points, reason: because('bad-blood', tie.with) }));
}
