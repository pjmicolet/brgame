import { assert, required } from './assert.ts';
import { Building, spotKey } from './building.ts';
import { CONFIG } from './config.ts';
import { HOSPITAL, HOSPITAL_FURNITURE, type HospitalFurniture } from './hospital-plan.ts';
import type { Layout, Room, Thing } from './places.ts';
import { THINGS } from './furniture.ts';
import { drawWeighted, isMedicine } from './items.ts';
import { nextInt, type Rng } from './rng.ts';
import { spotsOn, takeSpots } from './spots.ts';
import type { GridSpot, HospitalRoomKind, Item } from './types.ts';

/** The hospital as a place with rooms and things, worked out from its plan. */

/** By number, starting with the one people come in by. */
export const HOSPITAL_ROOMS = [
  'entrance-hall',
  'front-corridor',
  'waiting-room',
  'ward',
  'pharmacy',
  'back-corridor',
  'x-ray-room',
  'operating-theatre',
  'records',
  'stairs',
  'basement-corridor',
  'mortuary',
] as const satisfies readonly HospitalRoomKind[];

/** Every island has one of these two. */
const WITH_BACK_DOOR = layOut(new Building(HOSPITAL));
const FRONT_ONLY = layOut(new Building({ ...HOSPITAL, links: HOSPITAL.links.filter(({ look }) => look !== 'back-door') }));

export const layOutHospital = (rng: Rng): Layout =>
  nextInt(rng, 100) < CONFIG.hospital.backDoorPercent ? WITH_BACK_DOOR : FRONT_ONLY;

/** Number of the room that a tile belongs to. */
export function roomNumberAt(building: Building, spot: GridSpot): number {
  const room = HOSPITAL_ROOMS.findIndex((kind) => kind === building.roomAt(spot));
  assert(room >= 0, `There is no room at ${spotKey(spot)}`);
  return room;
}

function layOut(building: Building): Layout {
  const rooms = HOSPITAL_ROOMS.map((kind, number): Room => {
    const exits = building.plan.links.filter((link) => link.kind === 'outside' && roomNumberAt(building, link) === number);
    return {
      kind,
      doors: roomsBeside(building, number),
      secondExit: exits.some(({ look }) => look === 'back-door') ? 'back-door' : null,
      canLeave: exits.length > 0,
    };
  });
  return { kind: 'hospital', building, rooms, things: HOSPITAL_ROOMS.flatMap((_, room) => thingsIn(building, room)) };
}

function roomsBeside(building: Building, room: number): number[] {
  const beside = building.plan.links.flatMap((link) => {
    const step = building.stepFrom(link, link.side);
    if (!step) return [];
    const [a, b] = [roomNumberAt(building, link), roomNumberAt(building, step.to)];
    if (a === b) return [];
    return a === room ? [b] : b === room ? [a] : [];
  });
  return [...new Set(beside)].sort((a, b) => a - b);
}

function thingsIn(building: Building, room: number): Thing[] {
  const searchable = building.plan.furniture.flatMap(({ kind, level, x, y }) => {
    const at = { level, x, y };
    const thing = HOSPITAL_FURNITURE[kind as HospitalFurniture];
    return thing && roomNumberAt(building, at) === room ? [{ kind: thing, at }] : [];
  });
  const spots = takeSpots(searchable.map(({ kind }) => kind), spotsOn('wall'), spotsOn('floor'));
  return searchable.map(({ kind, at }, i) => ({ kind, room, spot: spots[i] as Thing['spot'], at }));
}

/** Ids of the things that these items are in. Each has one of its own, as far as there are enough. */
export function drawMedicineSpots(rng: Rng, items: readonly Item[], things: readonly Thing[]): number[] {
  const free = things.flatMap(({ kind }, id) => (THINGS[kind].suits.includes('medicine') ? [id] : []));
  return items.map(({ type }) => {
    assert(isMedicine(type), `The hospital has no place for ${type}`);
    const weights: Partial<Record<HospitalRoomKind, number>> = CONFIG.hospital.medicineWeights[type];
    const weightOf = (id: number) => weights[required(HOSPITAL_ROOMS[things[id]?.room ?? -1], `Thing ${id} is in no room`)] ?? 0;
    const chosen = drawWeighted(rng, free.map((id) => ({ type: id, weight: weightOf(id) })));
    if (free.length > 1) free.splice(free.indexOf(chosen), 1);
    return chosen;
  });
}
