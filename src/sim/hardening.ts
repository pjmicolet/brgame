import { hoursToTicks } from './clock.ts';
import { CONFIG } from './config.ts';
import { because, type Factor } from './judge.ts';
import { qualityOf } from './qualities.ts';
import type { Experience, Mind, Ticks } from './types.ts';

/** How what people live through makes them readier to attack anyone. */

const { kinds, hardening: RULES } = CONFIG.experiences;

type Event = Omit<Experience, 'hardening'>;

/** The `hardening` of one more experience, before it is added to the others. */
export function hardeningBy(mind: Mind, event: Event): number {
  const { hardening = 0 } = kinds[event.kind];
  if (hasCounted(mind.experiences, event)) return 0;
  const gentleness = RULES.gentle.reduce((sum, trait) => sum + qualityOf(mind, trait) - 50, 0);
  return Math.round((hardening * (100 - (gentleness * RULES.gentlePercent) / 100)) / 100);
}

const isWatched = ({ kind }: Event): boolean => kind === 'watched-attack' || kind === 'watched-killing';
const isLoss = ({ kind }: Event): boolean => kind === 'killed-companion';

/** Whether the same fight has hardened them already. The clock stands still during a fight. */
function hasCounted(experiences: readonly Experience[], event: Event): boolean {
  const before = experiences.filter(({ time }) => time === event.time);
  if (event.kind === 'attacked') return before.some(({ kind, who }) => kind === 'attacked' && who === event.who);
  return isWatched(event) && before.some((one) => isWatched(one) || isLoss(one));
}

/** Whoever loses a companion in a fight that they watched is hardened by the loss alone. */
export function withoutWatching(experiences: readonly Experience[], event: Event): readonly Experience[] {
  if (!isLoss(event)) return experiences;
  return experiences.map((one) => (isWatched(one) && one.time === event.time ? { ...one, hardening: 0 } : one));
}

export const fromHardening = ({ experiences }: Mind, now: Ticks): Factor => ({
  points: experiences.reduce((sum, experience) => sum + hardeningFrom(experience, now), 0),
  reason: because('hardened'),
});

/** What one experience adds to it by now. */
export const hardeningFrom = ({ hardening, time }: Experience, now: Ticks): number => hardening * sunkIn(now - time);

/** From 0 to 1. */
const sunkIn = (since: Ticks): number => Math.min(1, since / hoursToTicks(RULES.sinksInHours));
