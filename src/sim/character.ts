import { CONFIG } from './config.ts';
import { drawWeighted } from './items.ts';
import { traitOf } from './judge.ts';
import { between, nextInt, type Rng } from './rng.ts';
import type { Feeling, Goal, Mind, Temperament, Tie, Trait, Traits, Value } from './types.ts';

/** Who an NPC is when the run starts. */
export type Character = Pick<Mind, 'traits' | 'value' | 'goal' | 'feelings'>;

export const TRAITS: readonly Trait[] = ['loyal', 'generous', 'bold', 'calm', 'trusting', 'honest'];

export function createCharacter(rng: Rng, ties: readonly Tie[]): Character {
  const { min, max } = CONFIG.character.traits;
  const traits = Object.fromEntries(TRAITS.map((trait) => [trait, between(rng, min, max)])) as Traits;
  const value: Value = drawWeighted(rng, CONFIG.character.values);
  const { tieFeelings, tieSpread, looseSpread } = CONFIG.character;
  const spreadOf = ({ kind }: Tie) => (kind === 'ex' || kind === 'rival' ? looseSpread : tieSpread);
  const feelings = ties.map((tie) => ({
    toward: tie.with,
    ...vary(rng, tieFeelings[tie.kind], spreadOf(tie)),
  }));
  return { traits, value, goal: drawGoal(rng, traits, ties), feelings };
}

function drawGoal(rng: Rng, traits: Traits, ties: readonly Tie[]): Goal {
  const { protectPercent, scorePercent } = CONFIG.character;
  for (const { kind, with: target } of ties) {
    const roll = nextInt(rng, 100);
    if (roll < protectPercent[kind]) return { kind: 'protect', target };
    if (roll < protectPercent[kind] + scorePercent[kind]) return { kind: 'score', target };
  }
  return drawOwnGoal(rng, { traits });
}

/** A goal that is not about anyone else on the island. */
export function drawOwnGoal(rng: Rng, mind: Pick<Mind, 'traits'>): Goal {
  const goals = CONFIG.character.goals.map(({ type, weight, trait, isHigh }) => {
    const level = traitOf(mind, trait);
    return { type, weight: weight * (isHigh ? level : 100 - level) };
  });
  return { kind: drawWeighted(rng, goals), target: null };
}

function vary(rng: Rng, { affection, trust, fear }: Feeling, spread: number): Feeling {
  const around = (value: number, least: number) =>
    Math.min(100, Math.max(least, value + between(rng, -spread, spread)));
  return { affection: around(affection, -100), trust: around(trust, -100), fear: around(fear, 0) };
}

/** What someone makes of a stranger. The trusting expect more of people, and the timid fear them. */
export function firstImpression(rng: Rng, mind: Pick<Mind, 'traits'>): Feeling {
  const typical = {
    affection: 0,
    trust: Math.round((traitOf(mind, 'trusting') - 50) / 2),
    fear: Math.max(0, Math.round((50 - traitOf(mind, 'bold')) / 2)),
  };
  return vary(rng, typical, CONFIG.character.strangerSpread);
}

/** How someone tends to act day to day, which follows from their personality. */
export function temperamentOf(mind: Pick<Mind, 'traits'>): Temperament {
  const { boldFrom, restlessBelow } = CONFIG.character.temperament;
  if (traitOf(mind, 'bold') >= boldFrom) return 'bold';
  return traitOf(mind, 'calm') < restlessBelow ? 'restless' : 'cautious';
}
