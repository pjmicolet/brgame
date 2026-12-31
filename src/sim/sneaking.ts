import { CONFIG } from './config.ts';
import { nextTile } from './directions.ts';
import { isWalkable, terrainAt } from './map.ts';
import type { Contestant, GameState, Position } from './types.ts';
import { isOnGrid } from './walking.ts';
import { isInActiveZone, isInAnnouncedZone } from './in-zone.ts';

/** Going on past someone who has not noticed the player. */

export const canSneakPast = (state: GameState): boolean =>
  isOnGrid(state.contestants[state.playerId] as Contestant) || tileAhead(state) !== null;

/** Where the player comes to outdoors if they go straight on. Null if there is no way on, or they were not walking. */
export function tileAhead(state: GameState): Position | null {
  const heading = state.encounter?.heading;
  if (heading === undefined) return null;
  const { position } = state.contestants[state.playerId] as Contestant;
  const isInDanger = isInAnnouncedZone(state, position);
  let ahead = position;
  for (let i = 0; i < CONFIG.encounters.getAwaySteps; i++) {
    const next = nextTile(ahead, heading);
    const isClosed = isInActiveZone(state, next) || (!isInDanger && isInAnnouncedZone(state, next));
    if (isClosed || !isWalkable(terrainAt(state.map, next))) break;
    ahead = next;
  }
  return ahead === position ? null : ahead;
}
