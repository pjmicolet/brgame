import { hoursToTicks } from './clock.ts';
import { perception } from './condition.ts';
import { CONFIG } from './config.ts';
import { isEscapeItem } from './items.ts';
import { isHidden, isPickedClean, isVisibleTo } from './knowledge.ts';
import { distance } from './map.ts';
import { describePlace, hoardsIn, isOpened, traceOf, visibleScene } from './places.ts';
import { between, deriveRng, nextInt, RNG_STREAM } from './rng.ts';
import type { Contestant, DraftState, GameEvent, GameState, Item, PlaceId, Position } from './types.ts';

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
        isHidden(site) && !isVisibleTo(contestant, site) && distance(site.position, contestant.position) <= range,
    )
    .filter((site) => {
      // Draws even when the find is certain: skipping it would shift every later draw and break more recordings.
      const isNoticed = notices(draft, contestant, percent);
      const isOnOwnTile = distance(site.position, contestant.position) === 0;
      return isNoticed || isOnOwnTile;
    })
    .map(({ id }) => id);
}

/** From how many tiles away someone with a perception of 100 notices a hidden site. Always the same for one site. */
function noticeableFrom(seed: number, site: number): number {
  const { min, max } = CONFIG.scan.noticeableFrom;
  return between(deriveRng(seed, RNG_STREAM.siteNoticeability, site), min, max);
}

/** See the hidden sites that stand out from here. It takes no time, so it draws nothing: looking again must not help. */
export function scan(draft: DraftState, contestant: Contestant): GameEvent[] {
  const sharpness = perception(contestant, draft.time);
  const discovered = draft.sites
    .filter((site) => isHidden(site) && !isVisibleTo(contestant, site))
    .filter(({ id, position }) => 100 * distance(position, contestant.position) <= sharpness * noticeableFrom(draft.seed, id))
    .map(({ id }) => id);
  draft.contestants[contestant.id] = { ...contestant, discovered: [...contestant.discovered, ...discovered] };
  return [{ type: 'scanned', contestantId: contestant.id, discovered }];
}

export interface SearchResult {
  found: readonly Item[];
  discovered: number[];
  pickedClean: boolean;
}

/**
 * Open something and look through it. Everything in it is found, but for wild food, which can be missed.
 * Outdoors, the contestant may also notice a hidden site close by.
 */
export function inspect(
  draft: DraftState,
  contestant: Contestant,
  placeId: PlaceId,
  thing: number,
): SearchResult & { wasOpened: boolean } {
  const { nearbyRange, discoverPercent } = CONFIG.locations;
  const place = describePlace(draft, placeId);
  const isOutdoors = place.rooms[0]?.kind === 'outdoors';
  const discovered = isOutdoors ? discover(draft, contestant, nearbyRange, discoverPercent) : [];

  const wasOpened = isOpened(traceOf(draft, placeId), thing);
  const trace = leaveTrace(draft, placeId);
  if (!wasOpened) trace.opened.push(thing);
  trace.searched.push({ thing, by: contestant.id });

  const isWild = place.kind === 'forest' || place.kind === 'field';
  const pickedClean = isWild && isPickedClean(draft, contestant.position);
  const found: Item[] = [];
  for (const [index, hoard] of hoardsIn(draft, place).entries()) {
    if (hoard.thing !== thing || trace.taken.some((taken) => taken.item === index)) continue;
    if (isEscapeItem(hoard.item.type) && contestant.id !== draft.playerId) continue;
    if (isWild && !notices(draft, contestant, CONFIG.forage.findPercent)) continue;
    trace.taken.push({ item: index, by: contestant.id });
    found.push(hoard.item);
  }
  if (isWild && found.length > 0) useUpGround(draft, contestant.position);
  return { found, discovered, pickedClean, wasOpened };
}

/** Everything nobody has opened where a contestant is searching outdoors. Empty anywhere else. */
export function unsearchedOutdoors(state: GameState, { id }: Contestant): number[] {
  const scene = visibleScene(state, id);
  if (scene?.roomKind !== 'outdoors') return [];
  return scene.things.filter(({ isOpened }) => !isOpened).map(({ id }) => id);
}

/** Put a fresh copy of a place's trace in the draft, and return it to be added to. */
function leaveTrace(draft: DraftState, place: PlaceId) {
  const old = traceOf(draft, place);
  const trace = {
    opened: [...(old?.opened ?? [])],
    searched: [...(old?.searched ?? [])],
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
