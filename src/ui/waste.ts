import { hunger, isStarving, previewRest, previewSleep, type Action, type Contestant, type GameState } from '../sim/index.ts';

/** Why an action would cost time and do nothing for the player, or even kill them: `starve-to-death` is to sleep until they do. */
export type Waste = 'full-health' | 'starving' | 'starving-asleep' | 'starve-to-death' | 'full' | 'not-tired';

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
    case 'sleep': {
      const { healed, blockedBy, diesOfHunger } = previewSleep(player, state.time, action.hours);
      if (diesOfHunger) return 'starve-to-death';
      if (blockedBy === 'starving') return 'starving-asleep';
      return isRested(player) && healed === 0 ? 'not-tired' : null;
    }
    default:
      return null;
  }
}

const eatFirst = (player: Contestant): string => (hasFood(player) ? 'Eat something first.' : 'Find something to eat first.');

export function describeWaste(waste: Waste, player: Contestant, state: GameState): readonly string[] {
  switch (waste) {
    case 'full-health':
      return ['You are at full health already.', 'Resting would only pass the time.'];
    case 'starving':
      return ['You are too hungry to recover.', eatFirst(player)];
    case 'starving-asleep':
      return [
        isStarving(player, state.time) ? 'You are starving.' : 'You will be starving in your sleep.',
        'Sleep will not heal you, and hunger',
        'costs you health.',
        `You have ${player.health} of ${player.maxHealth} health left.`,
        eatFirst(player),
      ];
    case 'starve-to-death':
      return ['You would starve to death', 'before you wake.', `You have ${player.health} of ${player.maxHealth} health left.`, eatFirst(player)];
    case 'full':
      return ['You are not hungry.', 'Eating now would waste the food.'];
    case 'not-tired':
      return ['You are not tired at all.', 'Sleeping would do nothing for you.'];
  }
}
