import { required } from './assert.ts';
import { hasDeparted, isAlive } from './condition.ts';
import { CONFIG } from './config.ts';
import { isHeldBySoldiers, isLarge } from './large-places.ts';
import { distance, siteAt } from './map.ts';
import type {
  Contestant,
  ContestantId,
  DraftState,
  GameEvent,
  GameState,
  LargeKind,
  Position,
  Site,
  SiteKind,
  VisibleSite,
} from './types.ts';

/** Hidden sites have to be searched for. */
const SORTS: Readonly<Record<Exclude<SiteKind, LargeKind>, 'always-known' | 'hidden'>> = {
  base: 'always-known',
  lot: 'always-known',
  cache: 'hidden',
  food: 'hidden',
};

/** Large places are seen from nearby or shown by a radar. */
const sortOf = (kind: SiteKind) => (isLarge(kind) ? 'large' : SORTS[kind]);

export const isHidden = ({ kind }: Site): boolean => sortOf(kind) === 'hidden';

export const isVisibleTo = ({ discovered }: Contestant, { id, kind }: Site): boolean =>
  sortOf(kind) === 'always-known' || discovered.includes(id);

export function isOnHiddenCache({ sites }: GameState, contestant: Contestant): boolean {
  const site = siteAt(sites, contestant.position);
  return site?.kind === 'cache' && !isVisibleTo(contestant, site);
}

export function learnOf(draft: DraftState, id: ContestantId, site: Site): void {
  const contestant = required(draft.contestants[id], `No contestant ${id} to learn of site ${site.id}`);
  if (isVisibleTo(contestant, site)) return;
  draft.contestants[id] = { ...contestant, discovered: [...contestant.discovered, site.id] };
}

/** Let everyone who is close to a large place, or carries a radar, know of it from now on. */
export function noticeLargePlaces(draft: DraftState): GameEvent[] {
  const events: GameEvent[] = [];
  for (const site of draft.sites.filter(({ kind }) => isLarge(kind))) {
    for (const contestant of draft.contestants) {
      const { id } = contestant;
      if (!isAlive(contestant) || !hasDeparted(contestant, draft.time) || isVisibleTo(contestant, site)) continue;
      const how = howTheyNotice(contestant, site);
      if (how === null) continue;
      learnOf(draft, id, site);
      const isHeld = how === 'saw' && isHeldBySoldiers(site.kind);
      events.push({ type: 'learned-of-place', contestantId: id, site: site.id, how, ...(isHeld && { heldBySoldiers: true }) });
    }
  }
  return events;
}

function howTheyNotice({ position, items }: Contestant, site: Site): 'saw' | 'radar' | null {
  if (distance(position, site.position) <= CONFIG.sites.largeSeenFrom) return 'saw';
  return items.some(({ type }) => type === 'radar') ? 'radar' : null;
}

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
