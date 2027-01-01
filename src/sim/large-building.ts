import { required } from './assert.ts';
import { beside, Building, roomKindsOf } from './building.ts';
import { THINGS } from './furniture.ts';
import { drawWeighted } from './items.ts';
import { LARGE_PLACES } from './large-places.ts';
import type { Layout, Room, Thing } from './places.ts';
import { nextInt, type Rng } from './rng.ts';
import { spotsOn, takeSpots } from './spots.ts';
import type { BuildingPlan, Item, LargeKind, LargePlace, PlanLink } from './types.ts';

/** A large place as rooms and things, worked out from its plan. */

/** Every layout asked for so far, as working one out takes long. */
const LAYOUTS = new Map<string, Layout>();

export function layOutLargePlace(kind: LargeKind, rng: Rng, lockedRooms: readonly number[]): Layout {
  const { plan, backDoorPercent } = LARGE_PLACES[kind];
  const hasBackDoor = nextInt(rng, 100) < backDoorPercent;
  const key = `${kind}/${hasBackDoor}/${lockedRooms.join()}`;
  const known = LAYOUTS.get(key);
  if (known) return known;
  const layout = layOut(kind, lockUp(hasBackDoor ? plan : withoutBackDoor(plan), lockedRooms));
  LAYOUTS.set(key, layout);
  return layout;
}

const FRONT_ONLY = new WeakMap<BuildingPlan, BuildingPlan>();

/** Always the same object for a plan, as the UI keeps its pictures by plan. */
function withoutBackDoor(plan: BuildingPlan): BuildingPlan {
  const known = FRONT_ONLY.get(plan);
  if (known) return known;
  const frontOnly = { ...plan, links: plan.links.filter(({ look }) => look !== 'back-door') };
  FRONT_ONLY.set(plan, frontOnly);
  return frontOnly;
}

function lockUp(plan: BuildingPlan, rooms: readonly number[]): Building {
  const open = new Building(plan);
  const isLocked = (link: PlanLink) => link.kind === 'door' && roomsOf(open, link).some((room) => rooms.includes(room));
  return new Building(plan, plan.links.filter(isLocked));
}

/** On both sides of a door. */
const roomsOf = (building: Building, door: PlanLink): number[] =>
  [door, beside(door, door.side)].map((spot) => building.roomNumberAt(spot));

function layOut(kind: LargeKind, building: Building): Layout {
  const { plan, furniture } = LARGE_PLACES[kind];
  const rooms = roomKindsOf(plan).map((kind, number): Room => {
    const exits = building.plan.links.filter((link) => link.kind === 'outside' && building.roomNumberAt(link) === number);
    return {
      kind,
      doors: roomsBeside(building, number),
      lockedDoors: roomsLockedOff(building, number),
      secondExit: exits.some(({ look }) => look === 'back-door') ? 'back-door' : null,
      canLeave: exits.length > 0,
    };
  });
  return { kind, building, rooms, things: rooms.flatMap((_, room) => thingsIn(building, furniture, room)) };
}

function roomsBeside(building: Building, room: number): number[] {
  const beside = building.plan.links.flatMap((link) => {
    const step = building.stepFrom(link, link.side);
    if (!step) return [];
    const sides = [building.roomNumberAt(link), building.roomNumberAt(step.to)];
    return sides.includes(room) ? sides.filter((other) => other !== room) : [];
  });
  return [...new Set(beside)].sort((a, b) => a - b);
}

function roomsLockedOff(building: Building, room: number): number[] {
  return building.locked
    .map((door) => roomsOf(building, door))
    .flatMap((rooms) => (rooms.includes(room) ? rooms.filter((other) => other !== room) : []));
}

function thingsIn(building: Building, furniture: LargePlace['furniture'], room: number): Thing[] {
  const searchable = building.plan.furniture.flatMap(({ kind, level, x, y }) => {
    const at = { level, x, y };
    const thing = furniture[kind];
    return thing && building.roomNumberAt(at) === room ? [{ kind: thing, at, furniture: kind }] : [];
  });
  const spots = takeSpots(searchable.map(({ kind }) => kind), spotsOn('wall'), spotsOn('floor'));
  return searchable.map((thing, i) => ({ ...thing, room, spot: spots[i] as Thing['spot'] }));
}

/** Ids of the things that these items are in. Each has one of its own, as far as there are enough. */
export function drawLootSpots(rng: Rng, kind: LargeKind, items: readonly Item[], things: readonly Thing[]): number[] {
  const { plan, loot } = LARGE_PLACES[kind];
  const rooms = roomKindsOf(plan);
  const free = [...things.keys()];
  return items.map((item) => {
    const weights = required(loot.weights[item.type], `The ${kind} has no place for ${item.type}`);
    const weightOf = ({ room }: Thing) => weights[required(rooms[room], `The ${kind} has no room ${room}`)] ?? 0;
    const suitable = free.flatMap((id) => {
      const thing = things[id] as Thing;
      return THINGS[thing.kind].suits.includes(item.kind) ? [{ type: id, weight: weightOf(thing) }] : [];
    });
    const chosen = drawWeighted(rng, suitable);
    if (suitable.length > 1) free.splice(free.indexOf(chosen), 1);
    return chosen;
  });
}
