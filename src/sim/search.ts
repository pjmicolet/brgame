import { hoursToTicks } from './clock.ts';
import { perception } from './condition.ts';
import { CONFIG } from './config.ts';
import { createItem } from './items.ts';
import { isPickedClean, isVisibleTo } from './knowledge.ts';
import { distance, siteAt, terrainAt } from './map.ts';
import { describePlace, hoardsIn, placeOfSite, traceOf } from './places.ts';
import { nextInt } from './rng.ts';
import type { Contestant, DraftState, Item, PlaceId, Position, Trace } from './types.ts';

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
 * Open something and look through it. What lies in plain sight is always found, one item at a
 * time. What is well hidden can be missed, but is still there for whoever looks again. Outdoors,
 * the contestant may also notice a hidden site close by.
 */
export function inspect(
  draft: DraftState,
  contestant: Contestant,
  placeId: PlaceId,
  thing: number,
): SearchResult & { wasOpened: boolean } {
  const { nearbyRange, discoverPercent, wellHiddenFindPercent } = CONFIG.locations;
  const place = describePlace(draft, placeId);
  const isOutdoors = place.rooms[0]?.kind === 'outdoors';
  const discovered = isOutdoors ? discover(draft, contestant, nearbyRange, discoverPercent) : [];

  const wasOpened = traceOf(draft, placeId)?.opened.includes(thing) ?? false;
  const trace = leaveTrace(draft, placeId);
  if (!wasOpened) trace.opened.push(thing);

  const isWild = place.kind === 'forest' || place.kind === 'field';
  const pickedClean = isWild && isPickedClean(draft, contestant.position);
  const hoards = hoardsIn(draft, place);
  const index = hoards.findIndex(
    (hoard, i) =>
      hoard.thing === thing &&
      !trace.taken.includes(i) &&
      (!hoard.isWellHidden || notices(draft, contestant, wellHiddenFindPercent)),
  );
  const found = hoards[index]?.item ?? null;
  if (found) {
    trace.taken.push(index);
    if (isWild) useUpGround(draft, contestant.position);
  }
  return { found, discovered, pickedClean, wasOpened };
}

/** Put a fresh copy of a place's trace in the draft, and return it to be added to. */
function leaveTrace(draft: DraftState, place: PlaceId): { opened: number[]; taken: number[] } {
  const old: Trace | null = traceOf(draft, place);
  const trace = {
    opened: [...(old?.opened ?? [])],
    taken: [...(old?.taken ?? [])],
    since: old?.since ?? draft.time,
  };
  draft.traces[place] = trace;
  return trace;
}

/** Finding wild food uses up the ground around it for everyone, until it has had time to recover. */
function useUpGround(draft: DraftState, position: Position): void {
  const recoversAt = draft.time + hoursToTicks(CONFIG.forage.recoveryHours);
  const stillUsedUp = draft.foraged.filter((spot) => spot.recoversAt > draft.time);
  draft.foraged = [...stillUsedUp, { position, recoversAt }];
}

/**
 * TEMPORARY: the one-hour search that entering places replaces. Remove it, with the `search`
 * action, the `searched` event and `CONFIG.search`, once the UI no longer uses it.
 */
export function search(draft: DraftState, contestant: Contestant): SearchResult {
  const { nearbyRange, findPercent, foragePercent } = CONFIG.search;
  const { position } = contestant;
  const discovered = discover(draft, contestant, nearbyRange, findPercent);
  const nothing = { found: null, discovered, pickedClean: false };
  const site = siteAt(draft.sites, position);
  if (site && (isVisibleTo(contestant, site) || discovered.includes(site.id))) {
    const place = placeOfSite(site);
    const taken = traceOf(draft, place)?.taken ?? [];
    const index = site.items.findIndex((_, i) => !taken.includes(i));
    const found = site.items[index];
    if (!found || !notices(draft, contestant, findPercent)) return nothing;
    leaveTrace(draft, place).taken.push(index);
    return { ...nothing, found };
  }

  const terrain = terrainAt(draft.map, position);
  if (terrain !== 'forest' && terrain !== 'field') return nothing;
  if (isPickedClean(draft, position)) return { ...nothing, pickedClean: true };
  if (!notices(draft, contestant, foragePercent[terrain])) return nothing;
  useUpGround(draft, position);
  return { ...nothing, found: createItem('wild-plants') };
}
