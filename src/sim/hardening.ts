import { hoursToTicks } from './clock.ts';
import { CONFIG } from './config.ts';
import { because, type Factor } from './judge.ts';
import type { ContestantId, MemoryKind, Mind, Ordeal, Ticks, Trait } from './types.ts';

/** How what others do to people makes them readier to attack anyone. */

const RULES = CONFIG.lives.hardening;

/** The `hardening` of someone to whom one more thing happens, before they remember it. */
export function hardenedBy(mind: Mind, kind: MemoryKind, who: ContestantId | null, now: Ticks): readonly Ordeal[] {
  const { hardening, traits } = mind;
  const weight = (RULES.points as Partial<Record<MemoryKind, number>>)[kind];
  if (weight === undefined || (kind === 'attacked' && isInSameFight(mind, who, now))) return hardening;
  const gentleness = RULES.gentle.reduce((sum, trait: Trait) => sum + traits[trait] - 50, 0);
  const points = Math.round((weight * (100 - (gentleness * RULES.gentlePercent) / 100)) / 100);
  return [...hardening, { points, at: now }];
}

/** The clock stands still during a fight. */
const isInSameFight = ({ memories }: Mind, attacker: ContestantId | null, now: Ticks): boolean =>
  memories.some(({ kind, who, time }) => kind === 'attacked' && who === attacker && time === now);

export const fromHardening = ({ hardening }: Mind, now: Ticks): Factor => ({
  points: hardening.reduce((sum, { points, at }) => sum + points * sunkIn(now - at), 0),
  reason: because('hardened'),
});

/** From 0 to 1. */
const sunkIn = (since: Ticks): number => Math.min(1, since / hoursToTicks(RULES.sinksInHours));
