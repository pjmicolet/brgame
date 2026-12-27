import { hoursToTicks } from './clock.ts';
import { perception } from './condition.ts';
import { CONFIG } from './config.ts';
import { createItem } from './items.ts';
import { distance, siteAt, terrainAt } from './map.ts';
import { nextInt } from './rng.ts';
import type {
  Contestant,
  ContestantId,
  DraftState,
  GameState,
  Item,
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
};

const isVisibleTo = ({ discovered }: Contestant, { id, kind }: Site): boolean =>
  ALWAYS_VISIBLE[kind] || discovered.includes(id);

/** The sites a contestant knows about. What is inside is left out, since nobody knows that. */
export function visibleSites(state: GameState, id: ContestantId): VisibleSite[] {
  const contestant = state.contestants[id];
  if (!contestant) return [];
  return state.sites
    .filter((site) => isVisibleTo(contestant, site))
    .map(({ id, kind, position }) => ({ id, kind, position }));
}

/** Scale odds in percent by how well the contestant notices things right now, then try them. */
function notices(draft: DraftState, contestant: Contestant, percent: number): boolean {
  return nextInt(draft.rng, 10_000) < percent * perception(contestant, draft.time);
}

/** Look for hidden sites up to `range` tiles away, each with its own chance. Returns the new ones. */
function discover(
  draft: DraftState,
  contestant: Contestant,
  range: number,
  percent: number,
): number[] {
  return draft.sites
    .filter(
      (site) =>
        !isVisibleTo(contestant, site) && distance(site.position, contestant.position) <= range,
    )
    .filter(() => notices(draft, contestant, percent))
    .map(({ id }) => id);
}

/** Look around from a distance. Better perception reaches further as well as missing less. */
export function scan(draft: DraftState, contestant: Contestant): number[] {
  const { range, findPercent } = CONFIG.scan;
  const reach = Math.round((range * perception(contestant, draft.time)) / 100);
  return discover(draft, contestant, reach, findPercent);
}

export interface SearchResult {
  found: Item | null;
  discovered: number[];
  pickedClean: boolean;
}

/**
 * Go over the ground close by. Hidden sites come to light first. Then, on a site they know about,
 * the contestant looks for an item there. Anywhere else, they forage if the land allows it.
 */
export function search(draft: DraftState, contestant: Contestant): SearchResult {
  const { nearbyRange, findPercent } = CONFIG.search;
  const { position } = contestant;
  const discovered = discover(draft, contestant, nearbyRange, findPercent);
  const site = siteAt(draft.sites, position);
  if (site && (isVisibleTo(contestant, site) || discovered.includes(site.id))) {
    return { found: takeItem(draft, contestant, site), discovered, pickedClean: false };
  }
  return { ...forage(draft, contestant), discovered };
}

/** Try to find one item, removing it from the site. */
function takeItem(draft: DraftState, contestant: Contestant, site: Site): Item | null {
  const [item, ...rest] = site.items;
  if (!item || !notices(draft, contestant, CONFIG.search.findPercent)) return null;
  draft.sites[site.id] = { ...site, items: rest };
  return item;
}

/** Finding something uses up the ground around it for everyone, until it has had time to recover. */
function forage(
  draft: DraftState,
  contestant: Contestant,
): Pick<SearchResult, 'found' | 'pickedClean'> {
  const { position } = contestant;
  const terrain = terrainAt(draft.map, position);
  if (terrain !== 'forest' && terrain !== 'field') return { found: null, pickedClean: false };
  if (isPickedClean(draft, position)) return { found: null, pickedClean: true };

  const { findPercent, recoveryHours } = CONFIG.forage;
  if (!notices(draft, contestant, findPercent[terrain])) return { found: null, pickedClean: false };
  const recoversAt = draft.time + hoursToTicks(recoveryHours);
  const stillUsedUp = draft.foraged.filter((spot) => spot.recoversAt > draft.time);
  draft.foraged = [...stillUsedUp, { position, recoversAt }];
  return { found: createItem('wild-plants'), pickedClean: false };
}

function isPickedClean({ foraged, time }: GameState, position: Position): boolean {
  return foraged.some(
    (spot) => spot.recoversAt > time && distance(spot.position, position) <= CONFIG.forage.spotRange,
  );
}
