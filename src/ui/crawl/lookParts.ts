import { beside, type Building, type Direction, type GridSpot as Spot, type PlanLink as Link } from '../../sim/index.ts';
import { DIRECTIONS } from '../directions.ts';
import type { ColourName } from '../palette.ts';
import { Sketch } from '../sketch.ts';
import { fromShape, type Sprite } from '../sprites.ts';
import { tinyRows, tinyWidth } from '../tinyGlyphs.ts';
import type { CrawlLook, DoorView } from './art.ts';
import { tileWidthAt, WALL_ART, type EdgeView, type Plate, type Tile } from './crawlView.ts';
import { doorArt, isDoorLook, paintBackDoor, paintDoorway, paintEntrance, paintLeaf, paintLockedLeaf, paintStairs, type DoorLook } from './doorArt.ts';
import { TILE_SIZE } from './furnitureArt.ts';
import { pictureOf, type Picture } from './picture.ts';
import type { Decor } from './wallArt.ts';

/** Paints the walls, floors and ceilings of a building from what a large place says of each of its tiles. */

/** Real sizes, as in `placeSurfaces.ts`. `x` and `z` go on from tile to tile. */
export type Finish = (x: number, y: number) => ColourName;

export interface Look {
  wall: Finish;
  floor: Finish;
  ceiling: Finish;
  gloom?: number;
}

export interface Painting {
  lookAt: (room: string, spot: Spot) => Look;
  /** What is on one side of a tile. */
  hung: (room: string, spot: Spot, side: Direction, isWall: boolean) => Decor | undefined;
  litter: (spot: Spot, room: string) => ((s: Sketch) => void) | undefined;
  /** Steps of shade on top of those of the look. */
  gloom: (spot: Spot) => number;
  /** The name over a doorway. `isNear` is true on the side that its link is counted from. */
  signOn: (look: DoorLook, isNear: boolean, beyond: string) => string | null;
  /** The plate that sticks out over a door, and which way it does. */
  plateOf: (link: Link, beyond: string) => { plate: PlateText; out: Direction } | undefined;
}

export type PlateText = readonly [name: string, back: ColourName, front: ColourName];

function plateSprite(text: string, back: ColourName, front: ColourName): Sprite {
  const sketch = new Sketch(tinyWidth(text) + 6, 11);
  sketch.rect(0, 0, sketch.width, 11, 'ink');
  sketch.rect(1, 1, sketch.width - 2, 9, back);
  let x = 3;
  for (const character of text) {
    const rows = tinyRows(character);
    rows.forEach((row, y) => [...row].forEach((dot, across) => dot === '#' && sketch.dot(x + across, 3 + y, front)));
    x += (rows[0]?.length ?? 0) + 1;
  }
  return sketch;
}

const blankPlate = (width: number, height: number, back: ColourName, front: ColourName): Sprite =>
  fromShape(width, height, (x, y) => {
    if (x === 0 || y === 0 || x === width - 1 || y === height - 1) return 'ink';
    return height > 4 && y === height >> 1 && x > 1 && x < width - 2 ? front : back;
  });

/** Paints every wall, floor and ceiling once. `nameOf` gives the name of a kind of room. */
export function buildLook(building: Building, nameOf: (room: string) => string, painting: Painting): CrawlLook {
  const doors = new Map<Link, DoorView>();

  const edgeView = (spot: Spot, side: Direction, wall: Finish): EdgeView | null => {
    const edge = building.edgeAt(spot, side);
    if (edge === 'none') return null;
    const sketch = paintWall(spot, side, wall);
    painting.hung(building.roomAt(spot) as string, spot, side, edge === 'wall')?.(sketch);
    const { look } = edge === 'wall' ? { look: '' } : edge;
    if (edge === 'wall' || !isDoorLook(look)) {
      if (look === 'entrance') paintEntrance(sketch);
      if (look === 'back-door') paintBackDoor(sketch);
      if (look === 'stairs-down' || look === 'stairs-up') paintStairs(sketch, look === 'stairs-down');
      return { frame: pictureOf(sketch), isSolid: true, openness: 0 };
    }
    const isNear = edge.x === spot.x && edge.y === spot.y;
    paintDoorway(sketch, look, painting.signOn(look, isNear, nameOf(building.roomAt(beside(spot, side)) ?? '')));
    const [{ from, to, isDouble, hasHole = false }, leaf] = [doorArt(look), paintLeaf(look)];
    const view: EdgeView = { frame: pictureOf(sketch), isSolid: leaf !== null && !hasHole, openness: 0 };
    if (!leaf) return view;
    view.leaf = { picture: pictureOf(leaf), from, to, isDouble };
    const locked = { leaf: { ...view.leaf, picture: pictureOf(paintLockedLeaf(look) as Sketch) }, isSolid: true };
    const door = doors.get(edge) ?? { link: edge, edges: [], unlocked: { leaf: view.leaf, isSolid: view.isSolid }, locked };
    door.edges.push(view);
    doors.set(edge, door);
    return view;
  };

  const tileAt = (spot: Spot): Tile | null => {
    const room = building.roomAt(spot);
    if (room === null) return null;
    const { wall, floor, ceiling, gloom = 0 } = painting.lookAt(room, spot);
    return {
      floor: paintFlat(spot, floor, 128, painting.litter(spot, room)),
      ceiling: paintFlat(spot, ceiling, 64),
      gloom: gloom + painting.gloom(spot),
      edges: DIRECTIONS.map((side) => edgeView(spot, side, wall)),
    };
  };

  const tiles = building.plan.levels.map((rows, level) => rows.map((row, y) => [...row].map((_, x) => tileAt({ level, x, y }))));
  return { tiles, doors: [...doors.values()], plates: building.plan.levels.map((_, level) => platesOn(building, level, nameOf, painting)) };
}

function paintWall({ x, y }: Spot, side: Direction, wall: Finish): Sketch {
  const { width, height } = WALL_ART;
  const sketch = new Sketch(width, height);
  const perPixel = TILE_SIZE / width;
  // Patterns go on from one tile to the next.
  const start = { north: x, east: y, south: -x - 1, west: -y - 1 }[side] * width;
  sketch.each((across, down) => wall((start + across + 0.5) * perPixel, (height - down - 0.5) * perPixel));
  return sketch;
}

function paintFlat({ x, y }: Spot, finish: Finish, size: number, litter?: (s: Sketch) => void): Picture {
  const sketch = new Sketch(size, size);
  const perPixel = TILE_SIZE / size;
  sketch.each((across, down) => finish((x * size + across + 0.5) * perPixel, (y * size + down + 0.5) * perPixel));
  litter?.(sketch);
  return pictureOf(sketch);
}

const PLATE_HEIGHT = 0.745;

function platesOn(building: Building, level: number, nameOf: (room: string) => string, painting: Painting): Plate[] {
  return building.plan.links.flatMap((link) => {
    const beyond = nameOf(building.roomAt(beside(link, link.side)) ?? '');
    const hanging = link.level === level ? painting.plateOf(link, beyond) : undefined;
    if (!hanging) return [];
    const { plate } = hanging;
    const [near, middle, far] = [plateSprite(...plate), blankPlate(11, 7, plate[1], plate[2]), blankPlate(5, 4, plate[1], plate[2])];
    const out = beside({ level, x: 0, y: 0 }, hanging.out);
    const wall = beside({ level, x: 0, y: 0 }, link.side);
    return [{
      x: link.x + 0.5 + wall.x * 0.5,
      y: link.y + 0.5 + wall.y * 0.5,
      outX: out.x,
      outY: out.y,
      height: PLATE_HEIGHT,
      // The name shows once it fits in its half of a corridor. Any wider, it would seem to belong to the door at the end.
      spriteAt: (depth) => {
        if (near.width < tileWidthAt(depth) / 2) return near;
        if (depth < 4.6) return middle;
        return depth < 8 ? far : null;
      },
    }];
  });
}
