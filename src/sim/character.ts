import { required } from './assert.ts';
import { CONFIG } from './config.ts';
import { drawWeighted } from './items.ts';
import { fromTraits, sumOf } from './judge.ts';
import { qualityOf } from './qualities.ts';
import { between, nextInt, shuffle, type Rng } from './rng.ts';
import type { Range } from './config/characters.ts';
import type {
  Aim, BaseKind, DrawnModifier, Feeling, Goal, GoalKind, GoalReason, Mind, Modifier, ModifierKind, Temperament, Tie, Traits, Value,
} from './types.ts';

/** Who an NPC is when the run starts. */
export type Character = Pick<Mind, 'base' | 'traits' | 'modifiers' | 'value' | 'goal' | 'feelings'>;

/** One for each of these people. Fewer than in a full run are a random part of everyone in one. */
export function createCharacters(rng: Rng, people: readonly { ties: readonly Tie[] }[]): Character[] {
  const kinds = deal(rng, mapValues(CONFIG.bases, ({ number }) => number), 'ordinary', people.length);
  const pasts = deal(rng, CONFIG.modifiers.drawn, null, people.length);
  return people.map(({ ties }, index) => createCharacter(rng, ties, kinds[index] as BaseKind, pasts[index] as DrawnModifier | null));
}

/** `rest` is for everyone who is left once each kind has its number. */
function deal<Kind extends string, Rest>(rng: Rng, numbers: Readonly<Record<Kind, Range>>, rest: Rest, count: number): (Kind | Rest)[] {
  const others = CONFIG.cast.size - 1;
  const dealt: (Kind | Rest)[] = (Object.keys(numbers) as Kind[]).flatMap((kind) => {
    const { min, max } = numbers[kind];
    return Array<Kind>(between(rng, min, max)).fill(kind);
  });
  while (dealt.length < Math.max(others, count)) dealt.push(rest);
  shuffle(rng, dealt);
  return dealt.slice(0, count);
}

function createCharacter(rng: Rng, ties: readonly Tie[], base: BaseKind, past: DrawnModifier | null): Character {
  const { refusesToKill } = CONFIG.bases[base];
  const value: Value = drawWeighted(rng, CONFIG.character.values);
  const { tieFeelings, tieSpread, looseSpread } = CONFIG.character;
  const spreadOf = ({ kind }: Tie) => (kind === 'ex' || kind === 'rival' ? looseSpread : tieSpread);
  const feelings = ties.map((tie) => ({
    toward: tie.with,
    ...vary(rng, tieFeelings[tie.kind], spreadOf(tie)),
  }));
  return {
    base,
    traits: drawTraits(rng, base),
    // The past of whoever refuses to kill by nature tells of that instead.
    modifiers: past === null || refusesToKill ? [] : [fromPast(past, 'belief')],
    value,
    goal: drawGoal(rng, base, ties),
    feelings,
  };
}

export const drawTraits = (rng: Rng, base: BaseKind): Traits =>
  mapValues(CONFIG.bases[base].traits, ({ min, max }) => between(rng, min, max));

export const fromPast = (kind: ModifierKind, told: 'job' | 'belief'): Modifier =>
  ({ kind, cause: { type: 'past', told }, gained: 0, until: null, percent: 100 });

/** Null for those who have no goals. */
export function drawGoal(rng: Rng, base: BaseKind, ties: readonly Tie[]): Goal | null {
  const { goals } = CONFIG.bases[base];
  if (!goals) return null;
  const aim = drawTiedGoal(rng, ties) ?? drawOwnGoal(rng, { base });
  return { ...aim, strength: between(rng, goals.strength.min, goals.strength.max) };
}

function drawTiedGoal(rng: Rng, ties: readonly Tie[]): Aim | null {
  const { findPercent, killPercent } = CONFIG.character;
  for (const { kind, with: target } of ties) {
    const roll = nextInt(rng, 100);
    if (roll < findPercent[kind]) return { kind: 'find', target, why: 'itself' };
    if (roll < findPercent[kind] + killPercent[kind]) return { kind: 'kill', target, why: 'itself' };
  }
  return null;
}

/** A goal that is not about anyone else on the island. */
export function drawOwnGoal(rng: Rng, { base }: Pick<Mind, 'base'>): Aim {
  const { kinds } = required(CONFIG.bases[base].goals, `A ${base} has no goals`);
  const table = (Object.keys(kinds) as GoalKind[]).flatMap((kind) =>
    Object.entries(kinds[kind] ?? {}).map(([why, weight]) => ({ type: { kind, target: null, why: why as GoalReason }, weight })));
  return drawWeighted(rng, table);
}

const mapValues = <Key extends string, From, To>(record: Readonly<Record<Key, From>>, change: (value: From) => To): Record<Key, To> =>
  Object.fromEntries(Object.entries<From>(record).map(([key, value]) => [key, change(value)])) as Record<Key, To>;

function vary(rng: Rng, { affection, trust, fear }: Feeling, spread: number): Feeling {
  const around = (value: number, least: number) =>
    Math.min(100, Math.max(least, value + between(rng, -spread, spread)));
  return { affection: around(affection, -100), trust: around(trust, -100), fear: around(fear, 0) };
}

/** What someone makes of a stranger. The kind expect more of people, and the timid fear them. */
export function firstImpression(rng: Rng, mind: Pick<Mind, 'traits' | 'modifiers'>): Feeling {
  const { strangerTrust, strangerFear, strangerSpread } = CONFIG.character;
  const typical = {
    affection: 0,
    trust: Math.round(sumOf(fromTraits(mind, strangerTrust))),
    fear: Math.max(0, Math.round(sumOf(fromTraits(mind, strangerFear)))),
  };
  return vary(rng, typical, strangerSpread);
}

/** How someone tends to act day to day, which follows from their personality. */
export function temperamentOf(mind: Pick<Mind, 'traits' | 'modifiers'>): Temperament {
  const { boldFromAggression, restlessBelowDeterminism } = CONFIG.character.temperament;
  if (qualityOf(mind, 'aggression') >= boldFromAggression) return 'bold';
  return qualityOf(mind, 'determinism') < restlessBelowDeterminism ? 'restless' : 'cautious';
}
