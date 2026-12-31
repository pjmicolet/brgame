import { quadrantAt } from './map.ts';
import type { GameState, Position } from './types.ts';

/** Whether a tile is in a kill zone that is active now. */
export function isInActiveZone(state: GameState, position: Position): boolean {
  return isInside(state.zones.active, position);
}

/** Whether a tile is in a kill zone that becomes active at the next dawn. */
export function isInAnnouncedZone(state: GameState, position: Position): boolean {
  return isInside(state.zones.announced, position);
}

const isInside = (zones: readonly Position[], position: Position): boolean => {
  const { x, y } = quadrantAt(position);
  return zones.some((zone) => zone.x === x && zone.y === y);
};
