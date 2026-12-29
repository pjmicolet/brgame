import { CONFIG } from './config.ts';
import { distance } from './map.ts';
import type {
  Contestant,
  ContestantId,
  GameState,
  Position,
  Site,
  SiteKind,
  VisibleSite,
} from './types.ts';

const ALWAYS_VISIBLE: Readonly<Record<SiteKind, boolean>> = {
  base: true,
  lot: true,
  cache: false,
  food: false,
  hospital: true,
};

export const isVisibleTo = ({ discovered }: Contestant, { id, kind }: Site): boolean =>
  ALWAYS_VISIBLE[kind] || discovered.includes(id);

/** The sites a contestant knows about. What is inside is left out, since nobody knows that. */
export function visibleSites(state: GameState, id: ContestantId): VisibleSite[] {
  const contestant = state.contestants[id];
  if (!contestant) return [];
  return state.sites
    .filter((site) => isVisibleTo(contestant, site))
    .map(({ id, kind, position }) => ({ id, kind, position }));
}

/** Whether the wild food around here was found recently and has not grown back. */
export function isPickedClean({ foraged, time }: GameState, position: Position): boolean {
  return foraged.some(
    (spot) => spot.recoversAt > time && distance(spot.position, position) <= CONFIG.forage.spotRange,
  );
}
