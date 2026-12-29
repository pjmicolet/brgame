import { companionsView, visibleScene, type CompanionView, type Contestant, type GameState } from '../sim/index.ts';
import { SHORT_CONDITIONS, SHORT_DOING } from './encounterText.ts';
import { itemLabel } from './text.ts';

/** Words for the people who travel with the player. */

/** Their given name, or such as "Man, 30". */
export const shortNameOf = ({ name, sex, apparentAge }: Pick<CompanionView, 'name' | 'sex' | 'apparentAge'>): string =>
  name?.given ?? `${sex === 'female' ? 'Woman' : 'Man'}, ${apparentAge}`;

/**
 * The player's companions as `companionsView` has them, but with walls in between in a large place. The
 * view goes by the tile, which all rooms share, so that somebody in another room would count as beside them.
 */
export function companionsNow(state: GameState): CompanionView[] {
  const companions = companionsView(state);
  if (!visibleScene(state, state.playerId)?.floorPlan) return companions;
  const placeOf = (id: number) => (state.contestants[id] as Contestant).location;
  const here = placeOf(state.playerId);
  return companions.map((one) => {
    const there = placeOf(one.id);
    if (there?.place === here?.place && there?.room === here?.room) return one;
    return { ...one, condition: null, weapon: null, doing: null, direction: null, distance: null, canTalk: false };
  });
}

/** A companion's row in words: what the player can see of them, and never how hungry or tired they are. */
export function describeCompanion(companion: CompanionView, isArmed: boolean): { health: string; third: string; fourth: string } {
  const { condition, doing, distance, weapon } = companion;
  if (condition === null || doing === null) return { health: 'Not in sight', third: '', fourth: '' };
  const away = distance ? `${distance} ${distance === 1 ? 'step' : 'steps'}` : 'Beside you';
  const armed = weapon === null || weapon === 'none' ? 'No weapon' : itemLabel(weapon);
  return { health: SHORT_CONDITIONS[condition], third: SHORT_DOING[doing], fourth: isArmed ? armed : away };
}
