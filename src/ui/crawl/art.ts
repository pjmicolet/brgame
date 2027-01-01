import { beside, Building, spotKey, type BuildingPlan, type LargeLook, type PlanLink, type RoomKind } from '../../sim/index.ts';
import { DIRECTIONS } from '../directions.ts';
import { roomName } from '../placeText.ts';
import type { EdgeView, Plate, Standing, Tile } from './crawlView.ts';
import { furnitureView } from './furnitureArt.ts';
import { buildHospitalLook } from './hospitalLook.ts';
import { buildPlainLook } from './plainLook.ts';

/**
 * The one place that hands out the walls, doors and furniture of a large place to whoever draws it. They are
 * drawn in code so far; drawings from image files are to come in here, and nothing else need know.
 */

export interface DoorView {
  link: PlanLink;
  edges: EdgeView[];
  /** What both sides show of it unlocked, and while it is locked. */
  unlocked: Swinging;
  locked: Swinging;
}

type Swinging = Required<Pick<EdgeView, 'leaf' | 'isSolid'>>;

/** The walls, floors and ceilings of a large place. */
export interface CrawlLook {
  /** By floor, row and column. Null where the building is solid. */
  tiles: readonly (readonly (Tile | null)[])[][];
  /** Doors that can swing, with what is drawn of them on both sides. */
  doors: readonly DoorView[];
  plates: readonly (readonly Plate[])[];
}

/**
 * How each look is painted. What hangs and lies where is part of a look, so a plan that shares one with another
 * gets the same things in the same places.
 */
const PAINTERS: Readonly<Record<LargeLook, (building: Building, nameOf: (room: string) => string) => CrawlLook>> = {
  hospital: buildHospitalLook,
  mine: buildPlainLook,
  'power-station': buildPlainLook,
  lighthouse: buildPlainLook,
};

export interface BuildingArt {
  building: Building;
  look: CrawlLook;
  /** By floor. */
  furniture: readonly (readonly Furnishing[])[];
}

/** A piece of furniture where it stands, as it is and once it has been searched. */
export interface Furnishing {
  /** The `spotKey` of its tile. */
  spot: string;
  closed: Standing;
  opened: Standing;
}

/** What stands on a floor, given the tiles of the furniture that has been opened. */
export const standingOn = ({ furniture }: BuildingArt, level: number, opened: ReadonlySet<string>): Standing[] =>
  (furniture[level] ?? []).map((piece) => (opened.has(piece.spot) ? piece.opened : piece.closed));

const buildings = new WeakMap<BuildingPlan, Building>();
const painted = new WeakMap<BuildingPlan, Map<LargeLook, BuildingArt>>();

export function buildingFor(plan: BuildingPlan): Building {
  let building = buildings.get(plan);
  if (!building) buildings.set(plan, (building = new Building(plan)));
  return building;
}

/** The game calls it just a corridor, but the hospital has two of them. */
export const nameOfRoom = (room: string): string =>
  room === 'front-corridor' ? 'Front corridor' : roomName(room as Exclude<RoomKind, 'outdoors'>);

/** Painting it all takes a moment, so it is done once. */
export function artFor(plan: BuildingPlan, look: LargeLook): BuildingArt {
  let looks = painted.get(plan);
  if (!looks) painted.set(plan, (looks = new Map()));
  let art = looks.get(look);
  if (!art) {
    const building = buildingFor(plan);
    art = { building, look: PAINTERS[look](building, nameOfRoom), furniture: plan.levels.map((_, level) => placeFurniture(building, level, look)) };
    looks.set(look, art);
  }
  return art;
}

/** Outside the hospital, what was made for it is drawn as the everyday thing that it is searched as. */
const EVERYDAY: Readonly<Record<string, string>> = { 'hospital-bed': 'bed', 'fallen-bed': 'bed', trolley: 'table' };

function placeFurniture(building: Building, level: number, look: LargeLook): Furnishing[] {
  return building.plan.furniture
    .filter((thing) => thing.level === level)
    .map((thing) => {
      const { picture, opened, width, height, above, isTall } = furnitureView((look === 'hospital' ? undefined : EVERYDAY[thing.kind]) ?? thing.kind);
      // Tall things stand against a wall.
      const back = isTall ? DIRECTIONS.find((side) => building.edgeAt(thing, side) === 'wall') : undefined;
      const aside = back ? beside({ level, x: 0, y: 0 }, back) : { x: 0, y: 0 };
      const closed = { picture, width, height, above, x: thing.x + 0.5 + aside.x * 0.25, y: thing.y + 0.5 + aside.y * 0.25 };
      return { spot: spotKey(thing), closed, opened: { ...closed, picture: opened } };
    });
}
