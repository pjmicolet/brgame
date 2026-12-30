import { clockAt, hoursToTicks } from './clock.ts';
import { CONFIG } from './config.ts';
import { effectOf, firstFeeling } from './feelings.ts';
import { because, type Factor } from './judge.ts';
import type { Contestant, ContestantId, Feeling, GameState, Mind } from './types.ts';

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
    const memories = mind.memories
      .filter(({ who, kind }) => who === id && kind !== 'death')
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
  const { fromDay, most } = RULES.pressure;
  const share = Math.max(0, clockAt(now).day - fromDay) / (CONFIG.run.days - fromDay);
  return { points: most * share * nervesOf({ mind }), reason: because('days-running-out') };
}

/** How much someone lets time press on them. 1 is ordinary. */
export function nervesOf({ mind }: Pick<Npc, 'mind'>): number {
  const { ownLifePercent, noKillingPercent } = RULES.pressure;
  const value =
    mind.value === 'own-life' ? ownLifePercent : mind.value === 'no-killing' ? noKillingPercent : 100;
  const goal = RULES.goals[mind.goal.kind].pressurePercent;
  return (value * goal * (150 - mind.traits.calm)) / 1_000_000;
}

export const isHungry = ({ nourishedUntil }: Contestant, now: number): boolean =>
  nourishedUntil - now <= hoursToTicks(CONFIG.npc.eatWhenHoursLeft);

