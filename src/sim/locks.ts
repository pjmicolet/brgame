import { required } from './assert.ts';
import { roomKindsOf } from './building.ts';
import { THINGS } from './furniture.ts';
import { LARGE_PLACES, largePlaceOf, largeRng } from './large-places.ts';
import type { Thing } from './places.ts';
import { nextInt, RNG_STREAM } from './rng.ts';
import type { DraftState, GameState, Item, LargeKind, PlaceId, Site } from './types.ts';

/** Which rooms of a large place are locked, and where its keys are. */

/** By number. */
export function lockedRooms({ openedDoors = [] }: Pick<GameState, 'openedDoors'>, { id, kind, loot }: Site): number[] {
  const { plan, locks } = largePlaceOf(kind);
  const rooms = roomKindsOf(plan);
  return locks.rooms
    .filter((room) => loot === 'full' || !locks.openedByLooters.includes(room))
    .map((room) => rooms.indexOf(room))
    .filter((room) => !openedDoors.some((door) => door.site === id && door.room === room));
}

/** For everyone, and for good. */
export function openDoorTo(draft: DraftState, site: Site, room: number): void {
  draft.openedDoors = [...(draft.openedDoors ?? []), { site: site.id, room }];
}

/** For whoever a scenario puts in a room that may be locked. */
export function unlockFor(draft: DraftState, site: Site, room: number): void {
  if (lockedRooms(draft, site).includes(room)) openDoorTo(draft, site, room);
}

/** For every locked room of one place. */
export const createKeys = (place: PlaceId): Item => ({ kind: 'tool', type: 'keys', place, owner: null });

/** Id of the thing that the keys are in, which is never one of `taken`. */
export function drawKeySpot(seed: number, kind: LargeKind, things: readonly Thing[], taken: readonly number[]): number {
  const { plan, locks } = LARGE_PLACES[kind];
  const rooms = roomKindsOf(plan);
  const withoutKeys = [...locks.rooms, ...locks.darkRooms];
  const free = things.flatMap((thing, id) => {
    const room = required(rooms[thing.room], `The ${kind} has no room ${thing.room}`);
    return THINGS[thing.kind].suits.length > 0 && !withoutKeys.includes(room) && !taken.includes(id) ? [id] : [];
  });
  const rng = largeRng(seed, RNG_STREAM.largeKeys, kind);
  return required(free[nextInt(rng, free.length)], `There is nowhere to put the keys of the ${kind}`);
}
