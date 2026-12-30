import type { ColourName } from '../palette.ts';
import { DARK_WOOD, ENAMEL, METAL, Sketch, WOOD, type Tones } from '../sketch.ts';
import { WALL_ART } from './crawlView.ts';
import { namePlate } from './wallArt.ts';

/** Ways through a wall: what surrounds them, and the part that swings. */

export interface DoorArt {
  /** Columns of the wall that the doorway takes up. */
  from: number;
  to: number;
  /** Rows from the ceiling down to the top of the doorway. */
  top: number;
  isDouble: boolean;
  frame: Tones;
  /** Null for an opening without a door. */
  leaf: ((s: Sketch, box: { x: number; y: number; width: number; height: number }) => void) | null;
  /** Whether something shows through while it is shut. */
  hasHole?: boolean;
  /** For things around the opening, painted after the frame. */
  extra?: (s: Sketch) => void;
  /** Colours of the plate with the name. */
  plate: readonly [back: ColourName, front: ColourName];
}

const { width: WIDTH, height: HEIGHT } = WALL_ART;

type Box = { x: number; y: number; width: number; height: number };
const halves = ({ x, y, width, height }: Box): Box[] => [
  { x, y, width: width / 2, height },
  { x: x + width / 2, y, width: width / 2, height },
];

const swing =
  (paint: Tones, pane: ColourName, isRound: boolean, kick: ColourName) =>
  (s: Sketch, box: Box): void =>
    halves(box).forEach(({ x, y, width, height }, i) => {
      s.box(x, y, width, height, paint);
      const middle = x + width / 2;
      if (isRound) {
        s.oval(middle, y + 24, 10, 10, 'ink');
        s.oval(middle, y + 24, 8, 8, pane);
        s.line([middle - 4, y + 27], [middle + 3, y + 20], 'sheet');
      } else {
        s.rect(middle - 9, y + 10, 18, 28, 'ink');
        s.rect(middle - 8, y + 11, 16, 26, pane);
        s.line([middle - 6, y + 24], [middle + 3, y + 14], 'sheet');
      }
      s.rect(x + 2, y + height - 16, width - 4, 14, kick);
      s.rect(i === 0 ? x + width - 7 : x + 4, y + 44, 3, 14, 'metalLight');
    });

const hazard = (s: Sketch, x: number, y: number, width: number, height: number) => {
  for (let row = 0; row < height; row++) {
    for (let column = 0; column < width; column++) s.dot(x + column, y + row, (column + row) % 14 < 7 ? 'brass' : 'ink');
  }
};

const SINGLE = { from: 36, to: 92, top: 22, isDouble: false } as const;
const DOUBLE = { from: 20, to: 108, top: 22, isDouble: true } as const;
const MINT: Tones = { light: 'mint', main: 'mintDark', dark: 'leafDeep' };
const BLUE: Tones = { light: 'clothBlue', main: 'clothBlue', dark: 'clothBlueDark' };
const RED: Tones = { light: 'clothRed', main: 'clothRed', dark: 'clothRedDark' };
const CONCRETE: Tones = { light: 'concreteLight', main: 'concrete', dark: 'concreteDark' };

const DOORS = {
  arch: { from: 10, to: 118, top: 20, isDouble: false, frame: WOOD, leaf: null, plate: ['wood', 'sheet'] },
  ward: { ...DOUBLE, frame: ENAMEL, leaf: swing(BLUE, 'glass', false, 'metal'), plate: ['clothBlueDark', 'sheet'] },
  wing: { ...DOUBLE, frame: METAL, leaf: swing(RED, 'tileLight', false, 'metalDark'), plate: ['clothRedDark', 'sheet'] },
  theatre: { ...DOUBLE, frame: METAL, leaf: swing(MINT, 'brass', true, 'metal'), plate: ['leafDeep', 'sheet'] },
  glass: {
    ...SINGLE,
    frame: { light: 'brass', main: 'strawDark', dark: 'earth' },
    plate: ['brass', 'ink'],
    leaf: (s, { x, y, width, height }) => {
      s.box(x, y, width, height, { light: 'brass', main: 'strawDark', dark: 'earth' });
      s.rect(x + 6, y + 6, width - 12, height - 24, 'tile');
      s.speckle(x + 6, y + 6, width - 12, height - 24, 'tileLight', 45);
      s.rect(x + 6, y + 40, width - 12, 3, 'strawDark');
      s.rect(x + width - 6, y + 40, 3, 10, 'metalLight');
    },
  },
  broken: {
    ...SINGLE,
    frame: ENAMEL,
    plate: ['mintDark', 'sheet'],
    hasHole: true,
    leaf: (s, { x, y, width, height }) => {
      s.box(x, y, width, height, { light: 'sheet', main: 'mint', dark: 'mintDark' });
      s.box(x + 7, y + 8, width - 14, 26, { light: 'mintDark', main: 'mint', dark: 'sheet' });
      s.box(x + 7, y + 48, width - 14, 28, { light: 'mintDark', main: 'mint', dark: 'sheet' });
      // Hacked open around the lock.
      s.shape([[x + 20, y + 27], [x + 34, y + 20], [x + 47, y + 26], [x + 53, y + 44], [x + 44, y + 58], [x + 28, y + 52]], 'woodLight');
      s.shape([[x + 24, y + 30], [x + 35, y + 24], [x + 45, y + 30], [x + 50, y + 44], [x + 42, y + 54], [x + 31, y + 47]], null);
      s.line([x + 20, y + 27], [x + 10, y + 12], 'woodDark', 2);
      s.line([x + 28, y + 52], [x + 16, y + 66], 'woodDark', 2);
      s.line([x + 44, y + 56], [x + 46, y + 72], 'woodDark');
    },
  },
  metal: {
    ...SINGLE,
    from: 30,
    to: 98,
    frame: { light: 'brass', main: 'strawDark', dark: 'ink' },
    plate: ['brass', 'ink'],
    leaf: (s, { x, y, width, height }) => {
      s.box(x, y, width, height, { light: 'metal', main: 'metalDark', dark: 'steel' });
      hazard(s, x + 3, y + 34, width - 6, 10);
      for (const row of [6, 28, 50, 76]) for (const column of [5, width - 8]) s.rect(x + column, y + row, 3, 3, 'metalLight');
      s.box(x + width - 14, y + 48, 6, 18, METAL);
      s.shape([[x + 34, y + 8], [x + 46, y + 29], [x + 22, y + 29]], 'brass');
      s.oval(x + 34, y + 22, 3, 3, 'ink');
    },
  },
  wood: {
    ...SINGLE,
    frame: DARK_WOOD,
    plate: ['woodDeep', 'straw'],
    leaf: (s, { x, y, width, height }) => {
      s.box(x, y, width, height, WOOD);
      s.box(x + 8, y + 8, width - 16, 34, { light: 'woodDark', main: 'sheetDark', dark: 'woodLight' });
      s.speckle(x + 10, y + 10, width - 20, 30, 'tileLight', 40);
      s.box(x + 8, y + 52, width - 16, 25, { light: 'woodDark', main: 'wood', dark: 'woodLight' });
      s.oval(x + width - 7, y + 47, 3, 3, 'brass');
    },
  },
  steel: {
    ...DOUBLE,
    frame: { light: 'metal', main: 'steel', dark: 'ink' },
    plate: ['sheetDark', 'ink'],
    leaf: (s, box) =>
      halves(box).forEach(({ x, y, width, height }, i) => {
        s.box(x, y, width, height, METAL);
        s.speckle(x + 2, y + height - 30, width - 4, 28, 'rockDark', 14);
        s.rect(x + 5, y + 8, width - 10, 1, 'metalDark');
        s.rect(x + 5, y + 66, width - 10, 1, 'metalDark');
        s.box(i === 0 ? x + width - 10 : x + 4, y + 28, 6, 24, { light: 'sheet', main: 'metalLight', dark: 'ink' });
      }),
  },
  stairwell: {
    from: 24,
    to: 104,
    top: 20,
    isDouble: false,
    frame: CONCRETE,
    leaf: null,
    plate: ['concreteDark', 'sheet'],
    extra: (s) => {
      hazard(s, 14, 20, 9, 87);
      hazard(s, 105, 20, 9, 87);
    },
  },
  cellar: { from: 18, to: 110, top: 16, isDouble: false, frame: { light: 'metal', main: 'rockDark', dark: 'rockDeep' }, leaf: null, plate: ['rockDark', 'sheet'] },
} satisfies Record<string, DoorArt>;

export type DoorLook = keyof typeof DOORS;
export const isDoorLook = (look: string): look is DoorLook => Object.hasOwn(DOORS, look);
export const doorArt = (look: DoorLook): DoorArt => DOORS[look];

/** Cuts the doorway out of a finished wall and puts a frame around it. */
export function paintDoorway(wall: Sketch, look: DoorLook, name: string | null): void {
  const { from, to, top, frame, extra, plate } = doorArt(look);
  wall.box(from - 6, top - 6, to - from + 12, HEIGHT - top + 12, frame);
  wall.rect(from - 1, top - 1, to - from + 2, HEIGHT - top + 1, 'ink');
  wall.rect(from, top, to - from, HEIGHT - top, null);
  extra?.(wall);
  if (name) namePlate(wall, name, 2, ...plate);
}

/** A leaf that is locked: whole, with a chain across it and a padlock. The hacked one is painted before anyone got at it. */
export function paintLockedLeaf(look: DoorLook): Sketch | null {
  const { from, to, top, leaf } = doorArt(look);
  if (!leaf) return null;
  const sketch = new Sketch(WIDTH, HEIGHT);
  const box = { x: from, y: top, width: to - from, height: HEIGHT - top };
  if (look === 'broken') {
    sketch.box(box.x, box.y, box.width, box.height, { light: 'sheet', main: 'mint', dark: 'mintDark' });
    sketch.box(box.x + 7, box.y + 8, box.width - 14, 26, { light: 'mintDark', main: 'mint', dark: 'sheet' });
    sketch.box(box.x + 7, box.y + 48, box.width - 14, 28, { light: 'mintDark', main: 'mint', dark: 'sheet' });
  } else leaf(sketch, box);
  chain(sketch, box.x, box.y + 30, box.x + box.width, box.y + 52);
  chain(sketch, box.x, box.y + 52, box.x + box.width, box.y + 30);
  padlock(sketch, box.x + box.width / 2, box.y + 34);
  return sketch;
}

function chain(s: Sketch, x: number, y: number, toX: number, toY: number): void {
  s.line([x, y], [toX - 1, toY], 'ink', 4);
  const links = Math.floor((toX - x) / 6);
  for (let i = 0; i < links; i++) s.rect(x + i * 6 + 1, Math.round(y + ((toY - y) * (i + 0.5)) / links), 4, 2, 'metalLight');
}

function padlock(s: Sketch, x: number, y: number): void {
  s.rect(x - 7, y - 2, 14, 12, 'ink');
  s.rect(x - 4, y, 8, 8, null);
  s.rect(x - 6, y - 1, 12, 10, 'metalLight');
  s.rect(x - 3, y + 2, 6, 7, 'ink');
  s.box(x - 10, y + 8, 20, 17, { light: 'sheet', main: 'brass', dark: 'earth' });
  s.oval(x, y + 14, 3, 3, 'ink');
  s.rect(x - 1, y + 15, 2, 6, 'ink');
}

export function paintLeaf(look: DoorLook): Sketch | null {
  const { from, to, top, leaf } = doorArt(look);
  if (!leaf) return null;
  const sketch = new Sketch(WIDTH, HEIGHT);
  leaf(sketch, { x: from, y: top, width: to - from, height: HEIGHT - top });
  return sketch;
}

/** Steps between two walls, going down into the dark or up into the light. */
export function paintStairs(wall: Sketch, isDown: boolean): void {
  wall.box(12, 12, 104, 101, CONCRETE);
  wall.rect(18, 18, 92, 89, 'hole');
  if (isDown) {
    for (let i = 0; i < 7; i++) {
      const [inset, y] = [18 + i * 4, 106 - i * 7];
      wall.rect(inset, y - 7, 128 - inset * 2, 7, i < 2 ? 'concrete' : i < 4 ? 'concreteDark' : 'steel');
      wall.rect(inset, y - 7, 128 - inset * 2, 2, i < 2 ? 'concreteLight' : i < 4 ? 'concrete' : 'concreteDark');
    }
    wall.shape([[18, 18], [44, 42], [44, 58], [18, 100]], 'concreteDark');
    wall.shape([[109, 18], [84, 42], [84, 58], [109, 100]], 'steel');
    wall.line([20, 62], [46, 48], 'brass', 3);
    wall.line([106, 62], [82, 48], 'brass', 3);
    namePlate(wall, 'Basement', 2, 'ink', 'brass');
    return;
  }
  for (let i = 0; i < 9; i++) {
    const [inset, y] = [18 + i * 3, 106 - i * 9];
    wall.rect(inset, y - 9, 128 - inset * 2, 9, i > 4 ? 'concrete' : 'concreteDark');
    wall.rect(inset, y - 9, 128 - inset * 2, 2, i > 4 ? 'concreteLight' : 'concrete');
  }
  wall.shape([[18, 18], [44, 18], [44, 30], [18, 106]], 'steel');
  wall.shape([[109, 18], [84, 18], [84, 30], [109, 106]], 'steel');
  wall.line([20, 70], [44, 22], 'brass', 3);
  wall.line([106, 70], [82, 22], 'brass', 3);
  namePlate(wall, 'Ground floor', 2, 'ink', 'sheet');
}

/** The big doors to the outside, blocked by whatever was at hand. */
export function paintEntrance(wall: Sketch): void {
  wall.box(8, 10, 112, 101, DARK_WOOD);
  for (const x of [14, 65]) {
    wall.rect(x, 16, 49, 91, 'ink');
    wall.rect(x + 2, 18, 45, 48, 'skyLow');
    wall.rect(x + 2, 46, 45, 20, 'leaf');
    wall.box(x + 1, 67, 47, 40, WOOD);
    wall.rect(x + 23, 18, 3, 48, 'woodDark');
  }
  for (const [y, tilt] of [[26, 8], [52, -7]] as const) {
    wall.shape([[2, y], [126, y + tilt], [126, y + tilt + 11], [2, y + 11]], 'ink');
    wall.shape([[3, y + 1], [125, y + tilt + 1], [125, y + tilt + 9], [3, y + 9]], 'woodLight');
    wall.line([4, y + 6], [124, y + tilt + 6], 'wood');
  }
  namePlate(wall, 'Way out', 1, 'jacketDark', 'sheet');
}

export function paintBackDoor(wall: Sketch): void {
  wall.box(28, 16, 72, 95, METAL);
  wall.box(33, 21, 62, 86, { light: 'mint', main: 'mintDark', dark: 'leafDeep' });
  wall.rect(38, 60, 52, 6, 'ink');
  wall.rect(38, 60, 52, 4, 'clothRed');
  wall.rect(52, 28, 24, 20, 'ink');
  wall.rect(53, 29, 22, 18, 'cloud');
  wall.line([53, 38], [74, 38], 'metalDark');
  wall.line([64, 29], [64, 46], 'metalDark');
  namePlate(wall, 'Way out', 2, 'jacketDark', 'sheet');
}
