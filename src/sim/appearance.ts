import { CONFIG } from './config.ts';
import type { Appearance, Contestant, EncounterView } from './types.ts';

/** What anyone can see of someone. */

/** Ages are only ever a guess. */
export const appearanceOf = ({ sex, age, isKiller }: Contestant): Appearance => ({
  sex,
  apparentAge: Math.round(age / 10) * 10,
  ...(isKiller && { isKiller }),
});

export function conditionOf({ health, maxHealth }: Contestant): NonNullable<EncounterView['condition']> {
  const { unhurtFrom, hurtFrom, badlyHurtFrom } = CONFIG.encounters.looks;
  const percent = (100 * health) / maxHealth;
  if (percent >= unhurtFrom) return 'unhurt';
  if (percent >= hurtFrom) return 'hurt';
  return percent >= badlyHurtFrom ? 'badly-hurt' : 'barely-standing';
}
