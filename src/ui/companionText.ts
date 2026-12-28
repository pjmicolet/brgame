import type { CompanionView } from '../sim/index.ts';
import { SHORT_CONDITIONS, SHORT_DOING } from './encounterText.ts';
import { itemLabel } from './text.ts';

/** Words for the people who travel with the player. */

/** Their given name, or such as "Man, 30". */
export const shortNameOf = ({ name, sex, apparentAge }: Pick<CompanionView, 'name' | 'sex' | 'apparentAge'>): string =>
  name?.given ?? `${sex === 'female' ? 'Woman' : 'Man'}, ${apparentAge}`;

/** A companion's row in words: what the player can see of them, and never how hungry or tired they are. */
export function describeCompanion(companion: CompanionView, isArmed: boolean): { health: string; third: string; fourth: string } {
  const { condition, doing, distance, weapon } = companion;
  if (condition === null || doing === null) return { health: 'Not in sight', third: '', fourth: '' };
  const away = distance ? `${distance} ${distance === 1 ? 'step' : 'steps'}` : 'Beside you';
  const armed = weapon === null || weapon === 'none' ? 'No weapon' : itemLabel(weapon);
  return { health: SHORT_CONDITIONS[condition], third: SHORT_DOING[doing], fourth: isArmed ? armed : away };
}
