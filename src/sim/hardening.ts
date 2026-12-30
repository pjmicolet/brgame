import { CONFIG } from './config.ts';
import { because, type Factor } from './judge.ts';
import type { MemoryKind, Mind, Trait } from './types.ts';

/** How what others do to people makes them readier to attack anyone. */

const RULES = CONFIG.lives.hardening;

/** The `hardening` of someone after one more thing has happened to them. */
export function hardenedBy({ hardening, traits }: Mind, kind: MemoryKind): number {
  const points = (RULES.points as Partial<Record<MemoryKind, number>>)[kind] ?? 0;
  const gentleness = RULES.gentle.reduce((sum, trait: Trait) => sum + traits[trait] - 50, 0);
  return hardening + Math.round((points * (100 - (gentleness * RULES.gentlePercent) / 100)) / 100);
}

export const fromHardening = ({ hardening }: Mind): Factor => ({ points: hardening, reason: because('hardened') });
