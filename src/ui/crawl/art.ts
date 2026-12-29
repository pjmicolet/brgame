import { beside, Building, type BuildingPlan, type RoomKind } from '../../sim/index.ts';
import { DIRECTIONS } from '../directions.ts';
import { roomName } from '../placeText.ts';
import type { Standing } from './crawlView.ts';
import { furnitureView } from './furnitureArt.ts';
import { buildHospitalLook, type HospitalLook } from './hospitalLook.ts';

/**
 * The one place that hands out the walls, doors and furniture of a large place to whoever draws it. They are
 * drawn in code so far; drawings from image files are to come in here, and nothing else need know.
 */

export interface BuildingArt {
  building: Building;
  look: HospitalLook;
  /** By floor. */
  furniture: readonly (readonly Standing[])[];
}

const buildings = new WeakMap<BuildingPlan, Building>();
const painted = new WeakMap<BuildingPlan, BuildingArt>();

export function buildingFor(plan: BuildingPlan): Building {
  let building = buildings.get(plan);
  if (!building) buildings.set(plan, (building = new Building(plan)));
  return building;
}

/** The game calls it just a corridor, but the hospital has two of them. */
export const nameOfRoom = (room: string): string =>
  room === 'front-corridor' ? 'Front corridor' : roomName(room as Exclude<RoomKind, 'outdoors'>);

/** Painting it all takes a moment, so it is done once. */
export function artFor(plan: BuildingPlan): BuildingArt {
  let art = painted.get(plan);
  if (!art) {
    const building = buildingFor(plan);
    art = { building, look: buildHospitalLook(building, nameOfRoom), furniture: plan.levels.map((_, level) => placeFurniture(building, level)) };
    painted.set(plan, art);
  }
  return art;
}

function placeFurniture(building: Building, level: number): Standing[] {
  return building.plan.furniture
    .filter((thing) => thing.level === level)
    .map((thing) => {
      const { picture, width, height, above, isTall } = furnitureView(thing.kind);
      // Tall things stand against a wall.
      const back = isTall ? DIRECTIONS.find((side) => building.edgeAt(thing, side) === 'wall') : undefined;
      const aside = back ? beside({ level, x: 0, y: 0 }, back) : { x: 0, y: 0 };
      return { picture, width, height, above, x: thing.x + 0.5 + aside.x * 0.25, y: thing.y + 0.5 + aside.y * 0.25 };
    });
}
