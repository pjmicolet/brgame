import type { Scene, ThingKind, VisibleThing } from '../sim/index.ts';
import { THING_ART } from './thingArt.ts';

/**
 * Where everything in a place stands, for drawing it and pointing at it. The sim only says roughly
 * where things are, so this finds each a spot that leaves the others in sight.
 *
 * Real sizes: x is across from the middle, z is away from the viewer, heights are from the floor.
 */
export const ROOM = {
  /** From the middle to each side wall. */
  half: 1.15,
  height: 1.25,
  eye: 0.8,
  /** How far away the far wall is. */
  far: 2.2,
} as const;

export type Target =
  | { type: 'thing'; thing: VisibleThing }
  | { type: 'door'; room: number };

export type Fixture = {
  target: Target;
  /** Height of its bottom edge and top edge. */
  low: number;
  high: number;
  /** How far it sticks out of a wall. */
  depth: number;
  /** Where on the walls of a room it is. Not there for anything else. */
  slot?: WallSlot;
} & (
  | { faces: 'viewer'; left: number; right: number; z: number }
  | { faces: 'left-wall' | 'right-wall'; near: number; away: number }
);

/** Parts of the walls, from left to right in the picture. */
export const WALL_SLOTS = ['left-near', 'left-far', 'far-left', 'far-middle', 'far-right', 'right-far', 'right-near'] as const;
export type WallSlot = (typeof WALL_SLOTS)[number];

const SIDE_SLOTS = { near: { near: 1.12, away: 1.56 }, far: { near: 1.66, away: 2.08 } } as const;
const FAR_SLOTS = { 'far-left': -0.68, 'far-middle': 0, 'far-right': 0.68 } as const;

/** Where a thing meant for each part of the room goes instead if that is taken, nearest first. */
const NEAREST: Readonly<Record<VisibleThing['spot']['side'], readonly WallSlot[]>> = {
  left: ['left-near', 'left-far', 'far-left', 'far-middle', 'far-right', 'right-far', 'right-near'],
  middle: ['far-middle', 'far-left', 'far-right', 'left-far', 'right-far', 'left-near', 'right-near'],
  right: ['right-near', 'right-far', 'far-right', 'far-middle', 'far-left', 'left-far', 'left-near'],
};
const FOR_DOORS: readonly WallSlot[] = [
  'far-left',
  'far-right',
  'left-far',
  'right-far',
  'far-middle',
  'left-near',
  'right-near',
];

const DOOR = { width: 0.38, height: 0.98 } as const;

const ON_FLOOR = {
  near: { left: -0.7, middle: 0, right: 0.7, z: 1.16 },
  far: { left: -0.68, middle: 0.02, right: 0.68, z: 1.78 },
} as const;
/** A little further back, clear of the middle of the row behind. */
const NEAR_MIDDLE_Z = 1.24;

const standsAgainstWall = (kind: ThingKind): boolean => THING_ART[kind].stands === 'against-wall';

export function layOut(scene: Scene): Fixture[] {
  return scene.roomKind === 'outdoors' ? layOutClearing(scene) : layOutRoom(scene);
}

/** What goes on a wall, and how much room it takes. */
interface Hanging {
  target: Target;
  width: number;
  low: number;
  high: number;
  depth: number;
}

/** How far away something in this part of the walls is. */
export function depthOf(slot: WallSlot): number {
  if (slot === 'far-left' || slot === 'far-middle' || slot === 'far-right') return ROOM.far;
  const { near, away } = SIDE_SLOTS[slot.endsWith('near') ? 'near' : 'far'];
  return (near + away) / 2;
}

/** The doors of a room and where they are in the picture, from left to right. */
export function doorsAcross(scene: Scene): { room: number; slot: WallSlot }[] {
  return layOut(scene)
    .flatMap(({ target, slot }) => (target.type === 'door' && slot ? [{ room: target.room, slot }] : []))
    .sort((a, b) => WALL_SLOTS.indexOf(a.slot) - WALL_SLOTS.indexOf(b.slot));
}

function layOutRoom({ things, doors }: Scene): Fixture[] {
  const onWalls = new Map<WallSlot, Hanging>();
  const hang = (choices: readonly WallSlot[], hanging: Hanging): void => {
    const slot = choices.find((choice) => !onWalls.has(choice));
    if (slot) onWalls.set(slot, hanging);
  };

  const tall = things.filter(({ kind }) => standsAgainstWall(kind));
  // What the sim puts on a wall chooses first, so that it hangs where the sim says.
  const inOrder = [...tall].sort((a, b) => Number(b.spot.surface === 'wall') - Number(a.spot.surface === 'wall'));
  for (const thing of inOrder) {
    const { side, depth: distance } = thing.spot;
    const own: WallSlot = side === 'middle' ? 'far-middle' : `${side}-${distance}`;
    const { width, height, above = 0, depth = 0 } = THING_ART[thing.kind];
    const target: Target = { type: 'thing', thing };
    hang([own, ...NEAREST[side]], { target, width, low: above, high: above + height, depth });
  }
  for (const room of doors) {
    const target: Target = { type: 'door', room };
    hang(FOR_DOORS, { target, width: DOOR.width, low: 0, high: DOOR.height, depth: 0 });
  }
  // Something that sticks out would hide what is flat on the wall beyond it.
  for (const side of ['left', 'right'] as const) {
    const [near, far] = [onWalls.get(`${side}-near`), onWalls.get(`${side}-far`)];
    if (near && far && near.depth > far.depth) {
      onWalls.set(`${side}-near`, far).set(`${side}-far`, near);
    }
  }
  const low = things.filter(({ kind }) => !standsAgainstWall(kind));
  return backToFront([
    ...[...onWalls].map(([slot, hanging]) => onWall(slot, hanging)),
    ...lowestInFront(low).map(onFloor),
  ]);
}

/** Where two things are in line, put the lower one in front, so that both can be seen. */
function lowestInFront(things: readonly VisibleThing[]): VisibleThing[] {
  const heightOf = ({ kind }: VisibleThing) => THING_ART[kind].height;
  return things.map((thing) => {
    const { spot } = thing;
    const other = things.find(
      (candidate) => candidate !== thing && candidate.spot.side === spot.side && candidate.spot.surface === spot.surface,
    );
    if (!other) return thing;
    const isLower = heightOf(thing) < heightOf(other);
    if (heightOf(thing) === heightOf(other) || isLower === (spot.depth === 'near')) return thing;
    return { ...thing, spot: { ...spot, depth: other.spot.depth } };
  });
}

/** When the ground is full, whatever is left over goes to the back. Make that something tall. */
function tallestAtBack(things: readonly VisibleThing[]): VisibleThing[] {
  const result = [...things];
  const heightOf = ({ kind }: VisibleThing) => THING_ART[kind].height;
  things.forEach((thing, i) => {
    if (standsAgainstWall(thing.kind) || thing.spot.surface === 'floor') return;
    let tallest = i;
    result.forEach((other, j) => {
      if (standsAgainstWall(other.kind) || other.spot.surface === 'wall') return;
      if (heightOf(other) > heightOf(result[tallest] as VisibleThing)) tallest = j;
    });
    const other = result[tallest] as VisibleThing;
    result[tallest] = { ...other, spot: thing.spot };
    result[i] = { ...thing, spot: other.spot };
  });
  return result;
}

function onWall(slot: WallSlot, { target, width, low, high, depth }: Hanging): Fixture {
  const common = { target, low, high, depth, slot };
  if (slot === 'far-left' || slot === 'far-middle' || slot === 'far-right') {
    const x = FAR_SLOTS[slot];
    // There is less room beside the middle than in it.
    const half = Math.min(width, slot === 'far-middle' ? 0.74 : 0.5) / 2;
    return { ...common, faces: 'viewer', left: x - half, right: x + half, z: ROOM.far - depth };
  }
  const [side, distance] = slot.split('-') as ['left' | 'right', 'near' | 'far'];
  return { ...common, faces: `${side}-wall`, ...SIDE_SLOTS[distance] };
}

function onFloor(thing: VisibleThing): Fixture {
  const { side, depth } = thing.spot;
  const { width, height } = THING_ART[thing.kind];
  const row = ON_FLOOR[depth];
  const z = side === 'middle' && depth === 'near' ? NEAR_MIDDLE_Z : row.z;
  return standing({ type: 'thing', thing }, row[side], z, width, height);
}

function standing(target: Target, x: number, z: number, width: number, height: number): Fixture {
  return { target, faces: 'viewer', left: x - width / 2, right: x + width / 2, z, low: 0, high: height, depth: 0 };
}

/** Places at the back of a clearing for tall things, and for what does not fit on the ground. */
const AT_BACK = [
  { x: -1.12, z: 2.15 },
  { x: 1.12, z: 2.15 },
  { x: -0.1, z: 2.5 },
  { x: 0.78, z: 2.6 },
  { x: -0.72, z: 2.6 },
] as const;

/** The one crate of a cache is all there is to see, so it stands nearer than other things and is drawn larger. */
const CACHE_CRATE = { z: 1.4, scale: 1.5 } as const;

function inCache(thing: VisibleThing): Fixture {
  const { width, height } = THING_ART[thing.kind];
  const { z, scale } = CACHE_CRATE;
  return standing({ type: 'thing', thing }, 0, z, width * scale, height * scale);
}

function layOutClearing({ placeKind, things }: Scene): Fixture[] {
  if (placeKind === 'cache') return things.map(inCache);
  const free = [...AT_BACK];
  const isLow = ({ kind, spot }: VisibleThing) => !standsAgainstWall(kind) && spot.surface === 'floor';
  const placed = tallestAtBack(things);
  const onGround = lowestInFront(placed.filter(isLow)).map(onFloor);
  const atBack = placed.filter((thing) => !isLow(thing)).map((thing) => {
    const { side } = thing.spot;
    const wanted = side === 'left' ? -1 : side === 'right' ? 1 : 0;
    free.sort((a, b) => Math.abs(a.x - wanted) - Math.abs(b.x - wanted));
    const { x, z } = free.shift() ?? AT_BACK[2];
    const { width, height } = THING_ART[thing.kind];
    return standing({ type: 'thing', thing }, x, z, width, height);
  });
  return backToFront([...atBack, ...onGround]);
}

/** Things on the floor stand out from the walls, so they count as nearer than what is on them. */
const distanceOf = (fixture: Fixture): number => {
  if (fixture.faces !== 'viewer') return fixture.near;
  return fixture.z >= ROOM.far - fixture.depth ? fixture.z : fixture.z - 0.15;
};

const backToFront = (fixtures: Fixture[]): Fixture[] =>
  fixtures.sort((a, b) => distanceOf(b) - distanceOf(a));
