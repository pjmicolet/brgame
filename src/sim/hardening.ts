import { CONFIG } from './config.ts';
import { because, type Factor } from './judge.ts';
import type { Hardening, MemoryKind, Mind, Ticks, Trait } from './types.ts';

/** How what others do to people makes them readier to attack anyone. */

const RULES = CONFIG.lives.hardening;

const hardeningAt = ({ before, latest, at }: Hardening, now: Ticks): number => (now > at ? before + latest : before);

/** The `hardening` of someone after one more thing has happened to them. */
export function hardenedBy({ hardening, traits }: Mind, kind: MemoryKind, now: Ticks): Hardening {
  const points = (RULES.points as Partial<Record<MemoryKind, number>>)[kind] ?? 0;
  const gentleness = RULES.gentle.reduce((sum, trait: Trait) => sum + traits[trait] - 50, 0);
  const added = Math.round((points * (100 - (gentleness * RULES.gentlePercent) / 100)) / 100);
  const isSameMoment = now === hardening.at;
  return { before: hardeningAt(hardening, now), latest: (isSameMoment ? hardening.latest : 0) + added, at: now };
}

export const fromHardening = ({ hardening }: Mind, now: Ticks): Factor => ({ points: hardeningAt(hardening, now), reason: because('hardened') });
