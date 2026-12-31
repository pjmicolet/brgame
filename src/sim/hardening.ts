import { hoursToTicks } from './clock.ts';
import { CONFIG } from './config.ts';
import { because, type Factor } from './judge.ts';
import type { Experience, Mind, Ticks, Trait } from './types.ts';

/** How what people live through makes them readier to attack anyone. */

const { kinds, hardening: RULES } = CONFIG.experiences;

type Event = Omit<Experience, 'hardening'>;

/** The `hardening` of one more experience, before it is added to the others. */
export function hardeningBy({ experiences, traits }: Mind, event: Event): number {
  const { hardening = 0 } = kinds[event.kind];
  if (event.kind === 'attacked' && isInSameFight(experiences, event)) return 0;
  const gentleness = RULES.gentle.reduce((sum, trait: Trait) => sum + traits[trait] - 50, 0);
  const weight = (hardening * RULES.percent[event.how]) / 100;
  return Math.round((weight * (100 - (gentleness * RULES.gentlePercent) / 100)) / 100);
}

/** The clock stands still during a fight. */
const isInSameFight = (experiences: readonly Experience[], { who: attacker, time: now }: Event): boolean =>
  experiences.some(({ kind, who, time }) => kind === 'attacked' && who === attacker && time === now);

export const fromHardening = ({ experiences }: Mind, now: Ticks): Factor => ({
  points: experiences.reduce((sum, experience) => sum + hardeningFrom(experience, now), 0),
  reason: because('hardened'),
});

/** What one experience adds to it by now. */
export const hardeningFrom = ({ hardening, time }: Experience, now: Ticks): number => hardening * sunkIn(now - time);

/** From 0 to 1. */
const sunkIn = (since: Ticks): number => Math.min(1, since / hoursToTicks(RULES.sinksInHours));
