import { CONFIG } from './config.ts';
import type { Mind, Modifier, Quality, Trait } from './types.ts';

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

const isDerived = (quality: Quality): quality is keyof typeof formulas => quality in formulas;

/** From 0 to 100, where 50 is ordinary. */
export function qualityOf(mind: Pick<Mind, 'traits' | 'modifiers'>, quality: Quality): number {
  const more = sumsOf(mind.modifiers)[quality] ?? 0;
  if (!isDerived(quality)) return within(mind.traits[quality] + more);
  const weights = formulas[quality];
  let level = 50 + more;
  for (const from in weights) level += (weights[from as Trait] ?? 0) * (qualityOf(mind, from as Trait) - 50);
  return within(level);
}

const within = (level: number): number => Math.round(Math.min(100, Math.max(0, level)));

export const refusesToKill = ({ base, modifiers }: Pick<Mind, 'base' | 'modifiers'>): boolean =>
  bases[base].refusesToKill === true || modifiers.some(({ kind }) => kinds[kind].refusesToKill);
