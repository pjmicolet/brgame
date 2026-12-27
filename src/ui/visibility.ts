import type { GameState, Site } from '../sim/index.ts';

/**
 * Sites the player is allowed to see. The final rule is undecided. For now lots are visible and
 * weapon caches and food sources are not, so nothing else in the UI should read `state.sites`.
 */
export function visibleSites(state: GameState): Site[] {
  return state.sites.filter(({ kind }) => kind === 'lot');
}
