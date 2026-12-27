import {
  actionCost,
  clockAt,
  CONFIG,
  isInActiveZone,
  isInAnnouncedZone,
  isWalkable,
  terrainAt,
  type Contestant,
  type Direction,
  type GameState,
  type Position,
} from '../sim/index.ts';
import { nextTile } from './directions.ts';

/** What to show for an area: closed until dawn, closing at dawn, or closed today and tomorrow. */
export type ZoneStatus = 'open' | 'active' | 'announced' | 'both';

export function zoneStatus(state: GameState, tile: Position): ZoneStatus {
  const active = isInActiveZone(state, tile);
  const announced = isInAnnouncedZone(state, tile);
  if (active) return announced ? 'both' : 'active';
  return announced ? 'announced' : 'open';
}

/** Whether each quadrant is closed now, in rows from the north-west. */
export function activeQuadrants(state: GameState): boolean[] {
  const { quadrants, quadrantTiles } = CONFIG.map;
  return Array.from({ length: quadrants * quadrants }, (_, i) =>
    isInActiveZone(state, {
      x: (i % quadrants) * quadrantTiles,
      y: Math.floor(i / quadrants) * quadrantTiles,
    }),
  );
}

/**
 * Whether to ask before this step, because it leads from open ground into a zone that kills this
 * contestant. That includes a zone that closes while the step is being taken.
 */
export function stepNeedsWarning(
  state: GameState,
  contestant: Contestant,
  direction: Direction,
): boolean {
  if (contestant.collar !== 'live' || isInActiveZone(state, contestant.position)) return false;
  const target = nextTile(contestant.position, direction);
  if (!isWalkable(terrainAt(state.map, target))) return false;
  const arrival = state.time + actionCost(contestant, { type: 'move', direction });
  const crossesDawn = clockAt(arrival).day > clockAt(state.time).day;
  return crossesDawn ? isInAnnouncedZone(state, target) : isInActiveZone(state, target);
}
