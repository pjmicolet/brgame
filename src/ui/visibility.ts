import type { GameState, Site } from '../sim/index.ts';

/**
 * Sites the player is allowed to see. Buildings are always visible. Weapon caches and food sources
 * are not shown at all yet, so nothing else in the UI should read `state.sites`.
 */
export function visibleSites(state: GameState): Site[] {
  return state.sites.filter(({ kind }) => kind === 'lot' || kind === 'base');
}
