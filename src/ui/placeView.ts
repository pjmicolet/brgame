import type { RoomKind, Scene } from '../sim/index.ts';
import { INK, PALETTE_SIZE, SHADE_LEVELS } from './palette.ts';
import { layOut, ROOM, type Fixture, type Target } from './placeLayout.ts';
import { roomInk, wildLook, type Surface, type WildKind } from './placeSurfaces.ts';
import { SCREEN, WINDOW, type Box, type Point } from './screen.ts';
import type { Sprite } from './sprites.ts';
import { pictureOf, THING_ART } from './thingArt.ts';

/** The inside of a place in one-point perspective. Painted once, then coloured when needed. */

const { width: WIDTH, height: HEIGHT } = WINDOW;
/** Where all lines away from the viewer meet, and pixels for one unit of size at a distance of one. */
const VANISH = { x: 120, y: 36 } as const;
const FOCAL = 120;

export const NOTHING = 255;

export interface PlaceView {
  targets: readonly Target[];
  /** Palette index, darkness and target of every pixel of the window. */
  inks: Uint8Array;
  shades: Uint8Array;
  owners: Uint8Array;
}

export function paintPlace(scene: Scene): PlaceView {
  const fixtures = layOut(scene);
  const view: PlaceView = {
    targets: fixtures.map(({ target }) => target),
    inks: new Uint8Array(WIDTH * HEIGHT),
    shades: new Uint8Array(WIDTH * HEIGHT),
    owners: new Uint8Array(WIDTH * HEIGHT).fill(NOTHING),
  };
  if (scene.roomKind === 'outdoors') paintClearing(view, scene.placeKind as WildKind);
  else paintRoom(view, scene.roomKind);
  fixtures.forEach((fixture, i) => paintFixture(view, fixture, i, scene.roomKind));
  return view;
}

function paintRoom({ inks, shades }: PlaceView, kind: Exclude<Scene['roomKind'], 'outdoors'>): void {
  for (let y = 0; y < HEIGHT; y++) {
    for (let x = 0; x < WIDTH; x++) {
      const dx = (x + 0.5 - VANISH.x) / FOCAL;
      const dy = (y + 0.5 - VANISH.y) / FOCAL;
      const toSide = ROOM.half / Math.abs(dx);
      const toFloor = dy > 0 ? ROOM.eye / dy : (ROOM.height - ROOM.eye) / -dy;
      const z = Math.min(ROOM.far, toSide, toFloor);
      let surface: Surface = 'far';
      if (z === toSide) surface = dx < 0 ? 'left' : 'right';
      else if (z === toFloor) surface = dy > 0 ? 'floor' : 'ceiling';
      const isWall = surface === 'left' || surface === 'right';
      const height = ROOM.eye - dy * z;
      const isLevel = surface === 'floor' || surface === 'ceiling';
      const along = isWall ? z : dx * z;
      const i = y * WIDTH + x;
      inks[i] = INK[roomInk(kind, surface, along, isLevel ? z : height)];
      // Corners are darker, which makes the shape of the room plain.
      const toCorner = isWall
        ? Math.min(height, ROOM.height - height, ROOM.far - z)
        : ROOM.half - Math.abs(dx * z);
      shades[i] = SURFACE_SHADE[surface] + (toCorner < 0.05 ? 2 : toCorner < 0.12 ? 1 : 0);
    }
  }
}

const SURFACE_SHADE: Readonly<Record<Surface, number>> = { far: 1, left: 3, right: 2, floor: 1, ceiling: 3 };

function paintClearing({ inks, shades }: PlaceView, kind: WildKind): void {
  const { edge, behind, ground } = wildLook(kind);
  for (let y = 0; y < HEIGHT; y++) {
    for (let x = 0; x < WIDTH; x++) {
      const i = y * WIDTH + x;
      if (y < edge) {
        inks[i] = INK[behind(x, y)];
        continue;
      }
      const z = (ROOM.eye * FOCAL) / (y + 0.5 - VANISH.y);
      inks[i] = INK[ground(((x + 0.5 - VANISH.x) / FOCAL) * z, z, 'floor')];
      shades[i] = y < edge + 3 ? 2 : 0;
    }
  }
}

const DOORWAY = { frame: 0.13, lintel: 0.07 } as const;

/** Ink at a point of a doorway, both from 0 to 1, starting at its top left. */
function doorwayInk(across: number, down: number): number {
  const isFrame = across < DOORWAY.frame || across > 1 - DOORWAY.frame || down < DOORWAY.lintel;
  if (!isFrame) return down > 0.94 && across > 0.3 && across < 0.7 ? INK.woodDeep : INK.ink;
  const isEdge = across < 0.04 || across > 0.96 || down < 0.02;
  return isEdge ? INK.woodDark : INK.woodLight;
}

function paintFixture(view: PlaceView, fixture: Fixture, owner: number, room: RoomKind): void {
  const { target, low, high, depth } = fixture;
  const picture = target.type === 'thing' ? pictureOf(target.thing.kind, target.thing.isOpened, room) : null;
  const side = target.type === 'thing' ? THING_ART[target.thing.kind].side : undefined;
  const inkAt = (across: number, down: number) =>
    picture ? sample(picture, across, down) : doorwayInk(across, down);

  if (fixture.faces === 'viewer') {
    const { left, right, z } = fixture;
    if (target.type === 'thing' && depth === 0 && low === 0) castShadow(view, left, right, z);
    const shade = room === 'outdoors' ? 0 : z > 1.5 ? 1 : 0;
    paintFlat(view, owner, left, right, low, high, z, shade, inkAt);
    return;
  }

  const sign = fixture.faces === 'left-wall' ? -1 : 1;
  const x = ROOM.half - depth;
  const { near, away } = fixture;
  // The side that faces along the wall is a flat face of its own, nearer than the front.
  if (depth > 0 && side) {
    const edges = sign < 0 ? ([-ROOM.half, -x] as const) : ([x, ROOM.half] as const);
    paintFlat(view, owner, edges[0], edges[1], low, high, near, 1, (across, down) =>
      across < 0.05 || across > 0.95 || down < 0.012 || down > 0.985 ? INK.ink : INK[side],
    );
  }
  const from = Math.floor(VANISH.x + (sign * x * FOCAL) / near);
  const to = Math.floor(VANISH.x + (sign * x * FOCAL) / away);
  for (let column = Math.min(from, to); column <= Math.max(from, to); column++) {
    const z = (sign * x * FOCAL) / (column + 0.5 - VANISH.x);
    const share = (z - near) / (away - near);
    if (share < 0 || share >= 1) continue;
    const across = sign < 0 ? share : 1 - share;
    paintColumn(view, owner, column, low, high, z, sign < 0 ? 2 : 1, (down) => inkAt(across, down));
  }
}

function paintFlat(
  view: PlaceView,
  owner: number,
  left: number,
  right: number,
  low: number,
  high: number,
  z: number,
  shade: number,
  inkAt: (across: number, down: number) => number,
): void {
  const from = VANISH.x + (left * FOCAL) / z;
  const to = VANISH.x + (right * FOCAL) / z;
  for (let x = Math.round(from); x < Math.round(to); x++) {
    const across = Math.min(0.999, Math.max(0, (x + 0.5 - from) / (to - from)));
    paintColumn(view, owner, x, low, high, z, shade, (down) => inkAt(across, down));
  }
}

/** One upright line of something at a distance, from its top (0) to its bottom (1). */
function paintColumn(
  { inks, shades, owners }: PlaceView,
  owner: number,
  x: number,
  low: number,
  high: number,
  z: number,
  shade: number,
  inkAt: (down: number) => number,
): void {
  if (x < 0 || x >= WIDTH) return;
  const top = VANISH.y + ((ROOM.eye - high) * FOCAL) / z;
  const bottom = VANISH.y + ((ROOM.eye - low) * FOCAL) / z;
  for (let y = Math.max(0, Math.round(top)); y < Math.min(HEIGHT, Math.round(bottom)); y++) {
    const ink = inkAt(Math.min(0.999, Math.max(0, (y + 0.5 - top) / (bottom - top))));
    if (ink === 0) continue;
    const i = y * WIDTH + x;
    inks[i] = ink;
    shades[i] = shade;
    owners[i] = owner;
  }
}

function sample({ width, height, pixels }: Sprite, across: number, down: number): number {
  return pixels[Math.floor(down * height) * width + Math.floor(across * width)] as number;
}

/** Darken the floor around the foot of something. */
function castShadow({ shades }: PlaceView, left: number, right: number, z: number): void {
  const y = VANISH.y + (ROOM.eye * FOCAL) / z;
  const middle = VANISH.x + ((left + right) / 2 / z) * FOCAL;
  const reach = ((right - left) / 2 / z) * FOCAL + 3;
  for (let down = -4; down <= 3; down++) {
    for (let across = -Math.ceil(reach); across <= reach; across++) {
      const [px, py] = [Math.round(middle + across), Math.round(y + down)];
      if (px < 0 || px >= WIDTH || py < 0 || py >= HEIGHT) continue;
      if ((across / reach) ** 2 + (down / 4) ** 2 > 1) continue;
      const i = py * WIDTH + px;
      shades[i] = Math.min(SHADE_LEVELS, (shades[i] as number) + 3);
    }
  }
}

/** Order for blending two levels of darkness without a third colour. */
const DITHER = [0, 0.5, 0.75, 0.25] as const;

/**
 * Colour a view into packed pixels as wide as the screen, inside `WINDOW`. `night` darkens
 * everything away from the middle. The target at `lit` is outlined.
 */
export function drawPlace(
  target: Uint32Array,
  { inks, shades, owners }: PlaceView,
  colours: Uint32Array,
  night: number,
  lit: number | null,
): void {
  const outline = colours[INK.line] as number;
  for (let y = 0; y < HEIGHT; y++) {
    for (let x = 0; x < WIDTH; x++) {
      const i = y * WIDTH + x;
      const fromMiddle = Math.hypot((x - VANISH.x) / 120, (y - 62) / 74);
      const dark = night * (0.5 + Math.max(0, fromMiddle - 0.35) * 5);
      const dither = DITHER[(y & 1) * 2 + (x & 1)] as number;
      const level = Math.min(SHADE_LEVELS, Math.floor((shades[i] as number) + dark + dither * 0.99));
      const colour = colours[level * PALETTE_SIZE + (inks[i] as number)] as number;
      const isEdge =
        lit !== null &&
        owners[i] !== lit &&
        ((x > 0 && owners[i - 1] === lit) ||
          (x < WIDTH - 1 && owners[i + 1] === lit) ||
          (y > 0 && owners[i - WIDTH] === lit) ||
          (y < HEIGHT - 1 && owners[i + WIDTH] === lit));
      target[(WINDOW.top + y) * SCREEN.width + WINDOW.left + x] = isEdge ? outline : colour;
    }
  }
}

/** Index of the target at a pixel of the window, allowing for a slightly unsteady hand. */
export function targetAt({ owners }: PlaceView, { x, y }: Point): number | null {
  for (const [dx, dy] of NEARBY) {
    const [column, row] = [x + dx, y + dy];
    if (column < 0 || row < 0 || column >= WIDTH || row >= HEIGHT) continue;
    const owner = owners[row * WIDTH + column] as number;
    if (owner !== NOTHING) return owner;
  }
  return null;
}
const NEARBY = [[0, 0], [-2, 0], [2, 0], [0, -2], [0, 2]] as const;

/** Where to point at something, and the top of what shows of it, in pixels of the window. */
export interface Mark {
  point: Point;
  top: number;
}

/** How far down in the window the floor is at some distance, and how tall something is there. */
export const floorAt = (z: number): number => VANISH.y + (ROOM.eye * FOCAL) / z;
export const sizeAt = (height: number, z: number): number => (height * FOCAL) / z;

/** What shows of one target, in pixels of the window. Null if nothing does. */
export function boundsOf({ owners }: PlaceView, target: number): Box | null {
  const edge = { left: Number(WIDTH), top: Number(HEIGHT), right: -1, bottom: -1 };
  owners.forEach((owner, i) => {
    if (owner !== target) return;
    const [x, y] = [i % WIDTH, Math.floor(i / WIDTH)];
    edge.left = Math.min(edge.left, x);
    edge.top = Math.min(edge.top, y);
    edge.right = Math.max(edge.right, x);
    edge.bottom = Math.max(edge.bottom, y);
  });
  const { left, top, right, bottom } = edge;
  return right < 0 ? null : { left, top, width: right - left + 1, height: bottom - top + 1 };
}

/** For each target, the visible pixel nearest to the middle of what shows of it. */
export function marksOf({ targets, owners }: PlaceView): Mark[] {
  const pixels: Point[][] = targets.map(() => []);
  owners.forEach((owner, i) => pixels[owner]?.push({ x: i % WIDTH, y: Math.floor(i / WIDTH) }));
  return pixels.map((own): Mark => {
    const total = own.reduce((sum, { x, y }) => ({ x: sum.x + x, y: sum.y + y }), { x: 0, y: 0 });
    const fromMiddle = ({ x, y }: Point) =>
      Math.hypot(x - total.x / own.length, y - total.y / own.length);
    let point: Point = own[0] ?? { x: 0, y: 0 };
    for (const other of own) if (fromMiddle(other) < fromMiddle(point)) point = other;
    return { point, top: own[0]?.y ?? 0 };
  });
}
