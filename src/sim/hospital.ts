import { CONFIG } from './config.ts';
import type { Layout, Room, Thing } from './places.ts';
import { nextInt, shuffle, type Rng } from './rng.ts';
import type { HospitalRoomKind, PlanDoor, PlanRoom, Position, Spot, ThingKind } from './types.ts';

/**
 * The hospital, laid out by hand. Its rooms are always the same and joined in the same way. Between
 * runs the plan can be mirrored, rooms along a corridor swap places, the furniture varies a little
 * and there may be a back door.
 */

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

const DOORS: readonly (readonly [HospitalRoomKind, HospitalRoomKind])[] = [
  ['entrance-hall', 'front-corridor'],
  ['front-corridor', 'waiting-room'],
  ['front-corridor', 'ward'],
  ['front-corridor', 'pharmacy'],
  ['front-corridor', 'back-corridor'],
  ['back-corridor', 'x-ray-room'],
  ['back-corridor', 'operating-theatre'],
  ['back-corridor', 'records'],
  ['back-corridor', 'stairs'],
  ['stairs', 'basement-corridor'],
  ['basement-corridor', 'mortuary'],
];

/** See `PlanRoom` for the units. */
type Area = Pick<PlanRoom, 'floor' | 'x' | 'y' | 'width' | 'height'>;
const area = (floor: number, x: number, y: number, width: number, height: number): Area =>
  ({ floor, x, y, width, height });

const PLAN_WIDTH = 12;

/*
 *   ground floor        basement, on the same scale
 *   +--+--+--+--+  0
 *   |  |  |  |  |       +-----------+  2
 *   +--+--+--+--+  3    | corridor  |
 *   | back corr.|       ++-----+----+  3
 *   +----+-+----+  4     |mortu|
 *   |    | |    |        |ary  |
 *   +----+ |    |        +-----+       7
 *   |    | +----+
 *   +--+-+-+-+--+  10
 *      | hall|
 *      +-----+     13
 */
const FIXED = {
  'entrance-hall': area(0, 3, 10, 6, 3),
  'front-corridor': area(0, 5, 4, 2, 6),
  'back-corridor': area(0, 0, 3, PLAN_WIDTH, 1),
  // Under all of the rooms at the back, so that the stairs can come down from any of them.
  'basement-corridor': area(-1, 0, 2, PLAN_WIDTH, 1),
  mortuary: area(-1, 1, 3, 6, 4),
} as const satisfies Partial<Record<HospitalRoomKind, Area>>;

/** Rooms that share these areas in any order. */
const ALONG_FRONT = {
  rooms: ['waiting-room', 'ward', 'pharmacy'],
  areas: [area(0, 0, 4, 5, 3), area(0, 0, 7, 5, 3), area(0, 7, 5, 5, 4)],
} as const;
const ALONG_BACK = {
  rooms: ['x-ray-room', 'operating-theatre', 'records', 'stairs'],
  areas: [area(0, 0, 0, 3, 3), area(0, 3, 0, 3, 3), area(0, 6, 0, 3, 3), area(0, 9, 0, 3, 3)],
} as const;

const FRONT_DOOR: Position = { x: 6, y: 13 };
const BACK_DOOR: Position = { x: 0, y: 3.5 };

/** A spot, and what can be there: one of these, each as likely. Null is nothing. */
type Furnishing = readonly [spot: Spot, choices: readonly (ThingKind | null)[]];

const on =
  (surface: Spot['surface']) =>
  (side: Spot['side'], depth: Spot['depth'], ...choices: (ThingKind | null)[]): Furnishing =>
    [{ side, depth, surface }, choices];
const wall = on('wall');
const floor = on('floor');

/** Corridors have so many doors that nothing else fits on their walls. */
const FURNITURE: Readonly<Record<HospitalRoomKind, readonly Furnishing[]>> = {
  'entrance-hall': [
    floor('left', 'far', 'counter'),
    floor('right', 'far', 'sofa'),
    floor('right', 'near', 'crate', 'table'),
    floor('left', 'near', 'papers', null),
    wall('right', 'far', 'cabinet', 'shelf'),
  ],
  'front-corridor': [
    floor('left', 'near', 'bed'),
    floor('right', 'near', 'papers', 'crate', null),
  ],
  'waiting-room': [
    floor('left', 'far', 'sofa'),
    floor('right', 'far', 'sofa'),
    floor('middle', 'near', 'table', 'papers'),
    floor('left', 'near', 'papers', null),
    wall('left', 'far', 'cabinet', 'shelf'),
  ],
  ward: [
    floor('left', 'near', 'bed'),
    floor('left', 'far', 'bed'),
    floor('right', 'far', 'bed'),
    floor('right', 'near', 'bed', 'drawers'),
    wall('right', 'far', 'curtain'),
    wall('left', 'far', 'cabinet', 'curtain'),
  ],
  pharmacy: [
    floor('middle', 'near', 'counter'),
    floor('left', 'far', 'drawers', 'crate'),
    wall('left', 'far', 'shelf'),
    wall('right', 'far', 'shelf'),
    wall('middle', 'far', 'cabinet', 'fridge'),
  ],
  'back-corridor': [
    floor('right', 'near', 'crate', 'bed'),
    floor('left', 'near', 'papers', null),
  ],
  'x-ray-room': [
    floor('middle', 'far', 'table'),
    floor('left', 'near', 'desk'),
    floor('right', 'near', 'papers', 'drawers'),
    wall('right', 'far', 'curtain'),
    wall('left', 'far', 'cabinet', null),
  ],
  'operating-theatre': [
    floor('middle', 'near', 'table'),
    floor('right', 'far', 'sink'),
    floor('left', 'near', 'drawers', null),
    wall('left', 'far', 'cabinet'),
    wall('right', 'near', 'curtain', 'shelf'),
  ],
  records: [
    floor('left', 'near', 'desk'),
    floor('right', 'near', 'papers', 'crate'),
    floor('right', 'far', 'drawers'),
    wall('left', 'far', 'shelf'),
    wall('right', 'far', 'shelf', 'cabinet'),
  ],
  stairs: [
    floor('right', 'near', 'crate', 'sacks'),
    floor('left', 'far', 'papers', 'sacks', null),
  ],
  'basement-corridor': [
    floor('left', 'near', 'crate', 'sacks'),
    floor('right', 'far', 'toolbox', 'crate', null),
  ],
  mortuary: [
    floor('left', 'far', 'drawers'),
    floor('right', 'far', 'drawers'),
    floor('middle', 'near', 'table'),
    floor('right', 'near', 'sink', null),
    wall('left', 'far', 'cabinet', 'curtain'),
  ],
};

export function layOutHospital(rng: Rng): Layout {
  const isMirrored = nextInt(rng, 2) === 1;
  const hasBackDoor = nextInt(rng, 100) < CONFIG.hospital.backDoorPercent;
  const areas = {
    ...FIXED,
    ...shareOut(rng, ALONG_FRONT),
    ...shareOut(rng, ALONG_BACK),
  } as Record<HospitalRoomKind, Area>;
  const exits: Partial<Record<HospitalRoomKind, Position>> = {
    'entrance-hall': FRONT_DOOR,
    ...(hasBackDoor && { 'back-corridor': BACK_DOOR }),
  };

  const areaOf = (kind: HospitalRoomKind): Area => {
    const { x, width, ...rest } = areas[kind];
    return { ...rest, width, x: isMirrored ? PLAN_WIDTH - x - width : x };
  };
  const mirror = ({ x, y }: Position): Position => ({ x: isMirrored ? PLAN_WIDTH - x : x, y });

  const things: Thing[] = [];
  const rooms = HOSPITAL_ROOMS.map((kind, number): Room => {
    const own = areaOf(kind);
    const doors = DOORS.filter((pair) => pair.includes(kind))
      .map(([a, b]) => doorBetween(own, a === kind ? b : a, areaOf(a === kind ? b : a)))
      .sort((a, b) => a.position.x - b.position.x || a.position.y - b.position.y);
    const exit = exits[kind];
    const secondExit = kind === 'back-corridor' && exit ? 'back-door' : null;

    for (const [spot, choices] of FURNITURE[kind]) {
      const thing = choices[nextInt(rng, choices.length)];
      if (thing) things.push({ kind: thing, room: number, spot });
    }
    if (secondExit) {
      // On the side where it is on the plan, for someone coming in from the front.
      const spot: Spot = { side: isMirrored ? 'right' : 'left', depth: 'near', surface: 'wall' };
      things.push({ kind: secondExit, room: number, spot });
    }
    return {
      kind,
      doors: doors.map(({ room }) => room),
      secondExit,
      canLeave: exit !== undefined,
      floorPlan: { ...own, doors, exit: exit ? mirror(exit) : null },
    };
  });
  return { kind: 'hospital', rooms, things };
}

/** Give each of these rooms one of the areas. */
function shareOut(
  rng: Rng,
  { rooms, areas }: { rooms: readonly HospitalRoomKind[]; areas: readonly Area[] },
): Partial<Record<HospitalRoomKind, Area>> {
  const free = [...areas];
  shuffle(rng, free);
  return Object.fromEntries(rooms.map((kind, i) => [kind, free[i] as Area]));
}

/** In the middle of where two rooms meet: a wall, or for rooms above each other, the part they share. */
function doorBetween(from: Area, to: HospitalRoomKind, there: Area): PlanDoor {
  const middle = (start: number, length: number, otherStart: number, otherLength: number): number =>
    (Math.max(start, otherStart) + Math.min(start + length, otherStart + otherLength)) / 2;
  return {
    room: HOSPITAL_ROOMS.indexOf(to),
    position: {
      x: middle(from.x, from.width, there.x, there.width),
      y: middle(from.y, from.height, there.y, there.height),
    },
    stairs: there.floor === from.floor ? null : there.floor > from.floor ? 'up' : 'down',
  };
}
