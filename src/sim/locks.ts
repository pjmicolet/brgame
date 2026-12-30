import { required } from './assert.ts';
import { CONFIG } from './config.ts';
import { THINGS } from './furniture.ts';
import { HOSPITAL_ROOMS } from './hospital.ts';
import type { Thing } from './places.ts';
import { deriveRng, nextInt, RNG_STREAM } from './rng.ts';
import type { DraftState, GameState, HospitalRoomKind, Site } from './types.ts';

/** Which rooms of the hospital are locked, and where the keys are. */

const LOCKABLE: readonly HospitalRoomKind[] = CONFIG.locks.rooms;
const WITHOUT_KEYS: readonly HospitalRoomKind[] = [...LOCKABLE, ...CONFIG.locks.darkRooms];

/** By number. Whoever took medicine before the run left the pharmacy open. */
export function lockedRooms({ openedDoors = [] }: Pick<GameState, 'openedDoors'>, { loot }: Site): number[] {
  return LOCKABLE.filter((kind) => kind !== 'pharmacy' || loot === 'full')
    .map((kind) => HOSPITAL_ROOMS.indexOf(kind))
    .filter((room) => !openedDoors.includes(room));
}

/** For everyone, and for good. */
export function openDoorTo(draft: DraftState, room: number): void {
  draft.openedDoors = [...(draft.openedDoors ?? []), room];
}

/** For whoever a scenario puts in a room that may be locked. */
export function unlockFor(draft: DraftState, site: Site, room: number): void {
  if (lockedRooms(draft, site).includes(room)) openDoorTo(draft, room);
}

/** Id of the thing that the keys are in, which is never one of `taken`. */
export function drawKeySpot(seed: number, things: readonly Thing[], taken: readonly number[]): number {
  const free = things.flatMap(({ kind, room }, id) => {
    const roomKind = required(HOSPITAL_ROOMS[room], `The hospital has no room ${room}`);
    return THINGS[kind].suits.length > 0 && !WITHOUT_KEYS.includes(roomKind) && !taken.includes(id) ? [id] : [];
  });
  return required(free[nextInt(deriveRng(seed, RNG_STREAM.hospitalKeys), free.length)], 'There is nowhere to put the keys');
}
