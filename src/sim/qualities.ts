import { CONFIG } from './config.ts';
import type { FormerTrait, Mind, Modifier, Quality, Trait } from './types.ts';

/** What someone is like by now: their traits, with everything that makes them differ from their base. */

const { bases, formulas, modifiers: { kinds } } = CONFIG;

type Sums = Partial<Record<Quality, number>>;

/** Decisions ask for this all the time. */
const cache = new WeakMap<readonly Modifier[], Sums>();

function sumsOf(modifiers: readonly Modifier[]): Sums {
  const known = cache.get(modifiers);
  if (known) return known;
  const sums: Sums = {};
  for (const { kind, percent } of modifiers) {
    for (const [quality, change] of Object.entries(kinds[kind].changes) as [Quality, number][]) {
      sums[quality] = (sums[quality] ?? 0) + (change * percent) / 100;
    }
  }
  cache.set(modifiers, sums);
  return sums;
}

const isDerived = (quality: Quality | FormerTrait): quality is keyof typeof formulas => quality in formulas;

/** From 0 to 100, where 50 is ordinary. */
export function qualityOf(mind: Pick<Mind, 'traits' | 'modifiers'>, quality: Quality | FormerTrait): number {
  const more = sumsOf(mind.modifiers)[quality as Quality] ?? 0;
  if (!isDerived(quality)) return within(mind.traits[quality] + more, { min: 0, max: 100 });
  const { weights } = formulas[quality];
  let level = 50 + more;
  for (const from in weights) level += (weights[from as Trait] ?? 0) * (qualityOf(mind, from as Trait) - 50);
  return within(level, formulas[quality]);
}

const within = (level: number, { min, max }: { min: number; max: number }): number =>
  Math.round(Math.min(max, Math.max(min, level)));

export const refusesToKill = ({ base, modifiers }: Pick<Mind, 'base' | 'modifiers'>): boolean =>
  bases[base].refusesToKill === true || modifiers.some(({ kind }) => kinds[kind].refusesToKill);
