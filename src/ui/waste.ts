import { hunger, previewRest, type Action, type Contestant, type GameState } from '../sim/index.ts';

/** Why an action would cost time and do nothing for the player. */
export type Waste = 'full-health' | 'starving' | 'full' | 'not-tired';

/** Below this the hunger bar looks empty, and food would add next to nothing. */
const FULL_BELOW = 0.04;

export const isFull = (contestant: Contestant, state: GameState): boolean =>
  hunger(contestant, state.time) < FULL_BELOW;

export const isRested = ({ fatigue }: Contestant): boolean => fatigue <= 0;

export const hasFood = ({ items }: Contestant): boolean => items.some(({ kind }) => kind === 'food');

/** What to say before letting the player do this for nothing, or null if it does something. */
export function wasteOf(state: GameState, player: Contestant, action: Action): Waste | null {
  switch (action.type) {
    case 'rest':
      return previewRest(player, state.time).blockedBy;
    case 'eat':
      return hasFood(player) && isFull(player, state) ? 'full' : null;
    case 'sleep':
      return isRested(player) ? 'not-tired' : null;
    default:
      return null;
  }
}

export function describeWaste(waste: Waste, player: Contestant): readonly [string, string] {
  switch (waste) {
    case 'full-health':
      return ['You are at full health already.', 'Resting would only pass the time.'];
    case 'starving':
      return ['You are too hungry to recover.', hasFood(player) ? 'Eat something first.' : 'Find something to eat first.'];
    case 'full':
      return ['You are not hungry.', 'Eating now would waste the food.'];
    case 'not-tired':
      return ['You are not tired at all.', 'Sleeping would only pass the time.'];
  }
}
