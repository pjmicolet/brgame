import { assert, required } from './assert.ts';
import { beside, Building, spotKey } from './building.ts';
import { CONFIG } from './config.ts';
import { HOSPITAL, HOSPITAL_FURNITURE, type HospitalFurniture } from './hospital-plan.ts';
import type { Layout, Room, Thing } from './places.ts';
import { THINGS } from './furniture.ts';
import { drawWeighted, isMedicine } from './items.ts';
import { nextInt, type Rng } from './rng.ts';
import { spotsOn, takeSpots } from './spots.ts';
import type { BuildingPlan, GridSpot, HospitalRoomKind, Item, PlanLink } from './types.ts';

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
const WITH_BACK_DOOR = HOSPITAL;
const FRONT_ONLY = { ...HOSPITAL, links: HOSPITAL.links.filter(({ look }) => look !== 'back-door') };

/** Every layout asked for so far, as working one out takes long. */
const LAYOUTS = new Map<string, Layout>();

export function layOutHospital(rng: Rng, lockedRooms: readonly number[]): Layout {
  const hasBackDoor = nextInt(rng, 100) < CONFIG.hospital.backDoorPercent;
  const key = `${hasBackDoor}/${lockedRooms.join()}`;
  const known = LAYOUTS.get(key);
  if (known) return known;
  const layout = layOut(lockUp(hasBackDoor ? WITH_BACK_DOOR : FRONT_ONLY, lockedRooms));
  LAYOUTS.set(key, layout);
  return layout;
}

function lockUp(plan: BuildingPlan, rooms: readonly number[]): Building {
  const open = new Building(plan);
  const isLocked = (link: PlanLink) => link.kind === 'door' && roomsOf(open, link).some((room) => rooms.includes(room));
  return new Building(plan, plan.links.filter(isLocked));
}

/** On both sides of a door. */
const roomsOf = (building: Building, door: PlanLink): number[] =>
  [door, beside(door, door.side)].map((spot) => roomNumberAt(building, spot));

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
      lockedDoors: roomsLockedOff(building, number),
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

function roomsLockedOff(building: Building, room: number): number[] {
  return building.locked
    .map((door) => roomsOf(building, door))
    .flatMap((rooms) => (rooms.includes(room) ? rooms.filter((other) => other !== room) : []));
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
