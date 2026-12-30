import {
  actionCost,
  clockAt,
  CONFIG,
  isInActiveZone,
  isInAnnouncedZone,
  wouldDieInZone,
  type Action,
  type Contestant,
  type GameState,
  type Position,
} from '../sim/index.ts';

/** What to show for an area: deadly until dawn, deadly from dawn, or deadly today and tomorrow. */
export type ZoneStatus = 'open' | 'active' | 'announced' | 'both';

export function zoneStatus(state: GameState, tile: Position): ZoneStatus {
  const active = isInActiveZone(state, tile);
  const announced = isInAnnouncedZone(state, tile);
  if (active) return announced ? 'both' : 'active';
  return announced ? 'announced' : 'open';
}

/** Whether each quadrant is deadly now, in rows from the north-west. */
export function activeQuadrants(state: GameState): boolean[] {
  const { quadrants, quadrantTiles } = CONFIG.map;
  return Array.from({ length: quadrants * quadrants }, (_, i) =>
    isInActiveZone(state, {
      x: (i % quadrants) * quadrantTiles,
      y: Math.floor(i / quadrants) * quadrantTiles,
    }),
  );
}

export type Risk =
  /** The step leads into a danger zone. */
  | 'enters-zone'
  /** The step leads into an area that will be one by the time it ends. */
  | 'arrives-after-dawn'
  /** The area becomes one while the contestant is still busy here. */
  | 'stays-past-dawn';

/** How an action would get this contestant killed by a danger zone, or null if it would not. */
export function riskOf(state: GameState, contestant: Contestant, action: Action): Risk | null {
  if (!wouldDieInZone(state, contestant, action)) return null;
  const end = state.time + actionCost(contestant, action);
  if (clockAt(end).day === clockAt(state.time).day) return 'enters-zone';
  return isInAnnouncedZone(state, contestant.position) ? 'stays-past-dawn' : 'arrives-after-dawn';
}
