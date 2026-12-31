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

/** Remember that they have seen the soldiers who hold a site. False if there are none, or if they had seen them before. */
export function seeSoldiersAt(draft: DraftState, id: ContestantId, site: Site): boolean {
  const contestant = required(draft.contestants[id], `No contestant ${id} to see the soldiers at site ${site.id}`);
  const { soldiersSeenAt = [] } = contestant;
  if (!isHeldBySoldiers(site.kind) || soldiersSeenAt.includes(site.id)) return false;
  draft.contestants[id] = { ...contestant, soldiersSeenAt: [...soldiersSeenAt, site.id] };
  return true;
}

/** Let everyone who is close to a large place, or carries a radar, know of it from now on, and those close by of its soldiers. */
export function noticeLargePlaces(draft: DraftState): GameEvent[] {
  const events: GameEvent[] = [];
  for (const site of draft.sites.filter(({ kind }) => isLarge(kind))) {
    for (const contestant of draft.contestants) {
      if (isAlive(contestant) && hasDeparted(contestant, draft.time)) events.push(...noticeLargePlace(draft, contestant, site));
    }
  }
  return events;
}

function noticeLargePlace(draft: DraftState, contestant: Contestant, site: Site): GameEvent[] {
  const how = howTheyNotice(contestant, site);
  if (how === null) return [];
  const about = { contestantId: contestant.id, site: site.id };
  const seesSoldiers = how === 'saw' && seeSoldiersAt(draft, contestant.id, site);
  if (isVisibleTo(contestant, site)) return seesSoldiers ? [{ type: 'saw-soldiers-hold', ...about }] : [];
  learnOf(draft, contestant.id, site);
  return [{ type: 'learned-of-place', ...about, how, ...(seesSoldiers && { heldBySoldiers: true }) }];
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
