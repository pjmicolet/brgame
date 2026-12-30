import { beside, type Building, type Direction, type GridSpot as Spot, type PlanLink as Link } from '../../sim/index.ts';
import { DIRECTIONS, turned } from '../directions.ts';
import { hash, noise } from '../noise.ts';
import type { ColourName } from '../palette.ts';
import { roomInk } from '../placeSurfaces.ts';
import { Sketch } from '../sketch.ts';
import { fromShape, type Sprite } from '../sprites.ts';
import { tinyRows, tinyWidth } from '../tinyGlyphs.ts';
import { tileWidthAt, WALL_ART, type EdgeView, type Plate, type Tile } from './crawlView.ts';
import { doorArt, isDoorLook, paintBackDoor, paintDoorway, paintEntrance, paintLeaf, paintLockedLeaf, paintStairs } from './doorArt.ts';
import { TILE_SIZE } from './furnitureArt.ts';
import { pictureOf, type Picture } from './picture.ts';
import {
  anatomy, archive, arrow, bareBricks, basins, bigLetter, blinds, boarded, both, brokenTiles, brokenWindow, clock, crack, damp,
  directory, drawers, extinguisher, eyeChart, films, fuses, handrail, hatch, landscape, lockers, medicine, notices, phone, pipes,
  coats, hands, portrait, radiation, radiator, seascape, seats, smear, teeth, valve, vent, window, type Decor,
} from './wallArt.ts';

/** What the hospital looks like from within, laid out by hand so that no two stretches are alike. */

/** Real sizes, as in `placeSurfaces.ts`. `x` and `z` go on from tile to tile. */
type Finish = (x: number, y: number) => ColourName;

const mod = (value: number, size: number): number => ((value % size) + size) % size;
const isLine = (value: number, size: number, thickness = 0.013): boolean => mod(value, size) < thickness;
const isChecked = (x: number, y: number, size: number): boolean => mod(Math.floor(x / size) + Math.floor(y / size), 2) === 0;

const tiled =
  (size: number, main: ColourName, gap: ColourName, other = main): Finish =>
  (x, y) =>
    isLine(x, size) || isLine(y, size) ? gap : isChecked(x, y, size) ? main : other;

/** Paint in bands, from the floor up: each reaches as high as it says. */
const bands =
  (...parts: readonly (readonly [top: number, look: ColourName | Finish])[]): Finish =>
  (x, y) => {
    const look = (parts.find(([top]) => y < top) ?? (parts[parts.length - 1] as (typeof parts)[number]))[1];
    return typeof look === 'string' ? look : look(x, y);
  };

const grubby =
  (main: ColourName, dirt: ColourName, seed: number, amount = 0.7): Finish =>
  (x, y) =>
    noise(x * 5, y * 4, seed) * 0.7 + noise(x * 24, y * 24, seed + 1) * 0.3 > amount ? dirt : main;

const bricks =
  (main: ColourName, dark: ColourName, gap: ColourName): Finish =>
  (x, y) => {
    const course = Math.floor(y / 0.125);
    const shift = mod(course, 2) * 0.125;
    if (isLine(y, 0.125, 0.018) || isLine(x + shift, 0.25, 0.018)) return gap;
    return hash(Math.floor((x + shift) / 0.25), course, 4) % 4 === 0 ? dark : main;
  };

const panelled = (light: ColourName, main: ColourName, dark: ColourName): Finish => (x, y) => {
  if (isLine(x, 0.375, 0.03)) return dark;
  if (isLine(x - 0.05, 0.375, 0.012) || isLine(x + 0.02, 0.375, 0.012)) return light;
  return y > 0.42 || y < 0.1 ? dark : main;
};

interface Look {
  wall: Finish;
  floor: Finish;
  ceiling: Finish;
  gloom?: number;
}

const panels =
  (every: number, light: ColourName = 'sheet', panel: ColourName = 'sheetDark', seam: ColourName = 'metal', missing = 0): Finish =>
  (x, z) => {
    const [across, along] = [mod(x, TILE_SIZE), mod(z, TILE_SIZE)];
    const tile = [Math.floor(x / 0.375), Math.floor(z / 0.375)] as const;
    const isLit = mod(Math.floor(x / TILE_SIZE) + Math.floor(z / TILE_SIZE), every) === 0;
    if (isLit && across > 0.39 && across < 1.12 && along > 0.55 && along < 0.95) return across < 0.42 || across > 1.09 ? 'metalDark' : light;
    if (missing && hash(...tile, 31) % 100 < missing) return isLine(x + z, 0.2, 0.03) ? 'metalDark' : 'hole';
    return isLine(x, 0.375) || isLine(z, 0.375) ? seam : panel;
  };

/** The coloured line on the floor that leads through each wing, between corners in tiles. */
const guide =
  (colour: ColourName, edge: ColourName, corners: readonly (readonly [x: number, y: number])[], floor: Finish): Finish =>
  (x, z) => {
    for (let i = 1; i < corners.length; i++) {
      const [[ax, ay], [bx, by]] = [corners[i - 1], corners[i]] as [readonly [number, number], readonly [number, number]];
      const [tx, ty] = [x / TILE_SIZE, z / TILE_SIZE];
      const dx = tx - Math.min(Math.max(tx, Math.min(ax, bx)), Math.max(ax, bx));
      const dy = ty - Math.min(Math.max(ty, Math.min(ay, by)), Math.max(ay, by));
      const far = Math.max(Math.abs(dx), Math.abs(dy));
      if (far < 0.06) return noise(x * 9, z * 9, 61) > 0.74 ? floor(x, z) : colour;
      if (far < 0.075) return edge;
    }
    return floor(x, z);
  };

const FRONT_LINE = [[6.5, 11], [6.5, 9], [0.5, 9], [0.5, 9], [8.5, 9], [8.5, 6]] as const;
const BACK_LINE = [[8.5, 6], [8.5, 3.5], [1.5, 3.5], [1.5, 4]] as const;

const frontFloor = guide('clothBlue', 'clothBlueDark', FRONT_LINE, tiled(0.375, 'sheet', 'sheetDark', 'tile'));
const backFloor = guide('clothRed', 'clothRedDark', BACK_LINE, (x, z) =>
  isLine(x, 0.75, 0.02) || isLine(z, 0.75, 0.02) ? 'metalDark' : noise(x * 8, z * 8, 71) > 0.66 ? 'metal' : 'sheetDark',
);
const wetFloor =
  (seed: number): Finish =>
  (x, z) => {
    const wet = noise(x * 1.4, z * 1.4, seed);
    if (wet > 0.7) return noise(x * 6, z * 2, seed + 1) > 0.62 ? 'metal' : 'steel';
    if (wet > 0.66) return 'rockDeep';
    return isLine(x, 0.75, 0.02) || noise(x * 22, z * 22, seed + 2) > 0.7 ? 'rockDark' : 'concreteDark';
  };
const underside =
  (pipe: ColourName | null, isAlongX: boolean): Finish =>
  (x, z) => {
    const across = mod(isAlongX ? z : x, TILE_SIZE);
    const along = isAlongX ? x : z;
    if (pipe && across > 0.3 && across < 0.52) return across < 0.35 ? 'metalLight' : across > 0.47 ? 'ink' : isLine(along, 0.75, 0.08) ? 'steel' : pipe;
    return mod(along, 0.75) < 0.16 ? 'rockDeep' : 'rockDark';
  };

const borrowed = (kind: Parameters<typeof roomInk>[0], ceiling: Finish = panels(2)): Look => ({
  wall: (x, y) => roomInk(kind, 'left', x, y),
  floor: (x, z) => roomInk(kind, 'floor', x, z),
  ceiling,
});

const LOOKS = {
  hall: {
    wall: bands([0.08, 'woodDeep'], [0.5, panelled('woodLight', 'wood', 'woodDark')], [0.54, 'woodLight'], [1.1, grubby('plaster', 'plasterDark', 3)], [1.14, 'brass'], [2, 'plasterDark']),
    floor: tiled(0.75, 'plaster', 'woodDark', 'clothRedDark'),
    ceiling: panels(2, 'line', 'plaster', 'plasterDark'),
  },
  // Clean and bright, with the blue band of the front wing.
  front: {
    wall: bands([0.07, 'clothBlueDark'], [0.5, grubby('tileLight', 'tile', 5)], [0.51, 'ink'], [0.62, 'clothBlue'], [0.63, 'ink'], [2, grubby('paper', 'plaster', 7)]),
    floor: frontFloor,
    ceiling: panels(3),
  },
  // The same band, but nobody has painted here for years.
  frontWest: {
    wall: bands([0.07, 'woodDeep'], [0.5, grubby('mintDark', 'leafDark', 9, 0.56)], [0.62, (x, y) => (noise(x * 7, y * 9, 10) > 0.55 ? 'plasterDark' : 'clothBlue')], [2, grubby('plasterDark', 'strawDark', 11, 0.55)]),
    floor: (x, z) => (noise(x * 3, z * 3, 81) > 0.6 ? 'earthDark' : isLine(x, 0.375) || isLine(z, 0.375) ? 'woodDark' : 'plasterDark'),
    ceiling: panels(99, 'sheet', 'plasterDark', 'woodDark', 22),
    gloom: 1.5,
  },
  // The way to the pharmacy: the blue band over green tiles.
  frontNorth: {
    wall: bands([0.07, 'leafDeep'], [0.49, tiled(0.125, 'mint', 'mintDark')], [0.51, 'ink'], [0.62, 'clothBlue'], [0.63, 'ink'], [0.72, 'sheet'], [0.76, 'mintDark'], [2, 'sheet']),
    floor: guide('clothBlue', 'clothBlueDark', FRONT_LINE, tiled(0.375, 'mint', 'mintDark', 'sheet')),
    ceiling: panels(2, 'sheet', 'sheetDark', 'mintDark'),
  },
  // Through the red doors: white tiles up to the ceiling.
  backSouth: {
    wall: bands([0.5, tiled(0.1875, 'sheet', 'sheetDark')], [0.62, 'clothRed'], [2, tiled(0.1875, 'sheet', 'sheetDark')]),
    floor: backFloor,
    ceiling: panels(2, 'sheet', 'metal', 'metalDark', 6),
    gloom: 0.6,
  },
  back: {
    wall: bands([0.06, 'metalDark'], [0.72, tiled(0.1875, 'tile', 'tileDark')], [0.74, 'ink'], [0.86, 'clothRed'], [0.88, 'ink'], [2, grubby('sheetDark', 'metal', 13, 0.6)]),
    floor: backFloor,
    ceiling: panels(3, 'line', 'metal', 'metalDark', 9),
    gloom: 1,
  },
  backWest: {
    wall: bands([0.06, 'leafDeep'], [0.72, tiled(0.1875, 'mintDark', 'leafDark')], [0.74, 'ink'], [0.86, 'clothRed'], [0.88, 'ink'], [2, grubby('mint', 'mintDark', 15, 0.6)]),
    floor: backFloor,
    ceiling: panels(3, 'line', 'metal', 'metalDark', 9),
    gloom: 0.8,
  },
  // Beyond the records, where the red band runs over bare plaster towards the back door.
  backEast: {
    wall: bands([0.1, 'woodDark'], [0.72, grubby('paperRose', 'paperRoseDark', 17, 0.5)], [0.86, 'clothRedDark'], [2, grubby('plaster', 'paperRoseDark', 19, 0.62)]),
    floor: (x, z) => (isLine(x, 0.25, 0.02) || isLine(z + Math.floor(x / 0.25) * 0.37, 1.1, 0.02) ? 'woodDeep' : mod(Math.floor(x / 0.25), 3) === 0 ? 'wood' : 'woodDark'),
    ceiling: panels(99, 'sheet', 'plasterDark', 'woodDark', 5),
    gloom: 0.4,
  },
  waiting: borrowed('waiting-room'),
  ward: borrowed('ward'),
  pharmacy: {
    wall: bands([0.08, 'mintDark'], [0.8, tiled(0.25, 'mint', 'mintDark', 'sheet')], [0.84, 'leafDark'], [2, 'sheet']),
    floor: tiled(0.25, 'tileLight', 'mintDark', 'mint'),
    ceiling: panels(2),
    gloom: 0.6,
  },
  xRay: {
    wall: (x, y) => {
      if (y > 0.94 && y < 1.04) return mod(x + y, 0.2) < 0.1 ? 'brass' : 'ink';
      if (isLine(x, 0.75, 0.03) || isLine(y, 0.47, 0.02)) return 'ink';
      return isLine(x - 0.09, 0.33, 0.03) && isLine(y - 0.05, 0.36, 0.03) ? 'metalLight' : 'metalDark';
    },
    floor: tiled(0.5, 'steel', 'ink', 'metalDark'),
    ceiling: panels(3, 'glass', 'metalDark', 'ink'),
    gloom: 1.6,
  },
  theatre: {
    wall: bands([0.06, 'leafDeep'], [1.0, tiled(0.125, 'mintDark', 'leafDeep')], [1.04, 'sheet'], [2, tiled(0.125, 'mint', 'mintDark')]),
    floor: (x, z) => (Math.hypot(x - 2.25, z - 3) < 0.12 ? 'ink' : tiled(0.25, 'mintDark', 'leafDeep', 'leafDark')(x, z)),
    ceiling: panels(99, 'sheet', 'mintDark', 'leafDeep'),
    gloom: 2.2,
  },
  records: { ...borrowed('records', panels(99, 'sheet', 'plasterDark', 'woodDark')), gloom: 1.2 },
  stairs: {
    wall: bands([0.5, 'concreteDark'], [0.58, (x, y) => (mod(x + y, 0.16) < 0.08 ? 'brass' : 'ink')], [2, grubby('concrete', 'concreteDark', 21, 0.58)]),
    floor: grubby('concreteDark', 'steel', 23, 0.6),
    ceiling: grubby('concrete', 'concreteDark', 25, 0.5),
    gloom: 1.4,
  },
  cellarStairs: {
    wall: bands([0.5, bricks('brickDark', 'woodDeep', 'rockDeep')], [0.58, (x, y) => (mod(x + y, 0.16) < 0.08 ? 'brass' : 'ink')], [2, bricks('brick', 'brickDark', 'mortar')]),
    floor: wetFloor(91),
    ceiling: underside(null, true),
    gloom: 1.4,
  },
  cellarLanding: {
    wall: bands([0.5, bricks('brick', 'brickDark', 'mortar')], [0.66, 'brass'], [0.68, 'ink'], [2, bricks('brick', 'brickDark', 'mortar')]),
    floor: wetFloor(93),
    ceiling: underside('metal', false),
    gloom: 1.6,
  },
  // Whitewashed from here on.
  cellarWhite: {
    wall: bands([0.4, bricks('rockMid', 'rockDark', 'rockDeep')], [2, bricks('plaster', 'plasterDark', 'rockMid')]),
    floor: wetFloor(93),
    ceiling: underside('metal', true),
    gloom: 2.2,
  },
  cellar: {
    wall: bricks('brick', 'brickDark', 'mortar'),
    floor: wetFloor(93),
    ceiling: underside('metal', true),
    gloom: 1.8,
  },
  cellarBend: {
    wall: bands([0.62, 'rockDark'], [0.66, 'ink'], [2, (x, y) => (isLine(y, 0.3, 0.02) || isLine(x, 0.75, 0.02) ? 'rockDark' : grubby('rockMid', 'rockDark', 27, 0.6)(x, y))]),
    floor: wetFloor(95),
    ceiling: underside('brick', false),
    gloom: 2.2,
  },
  cellarWest: {
    wall: (x, y) => (noise(x * 4, y * 5, 29) > 0.5 + y * 0.25 ? 'weedDark' : grubby('rockDark', 'rockDeep', 30, 0.5)(x, y)),
    floor: (x, z) => (noise(x * 14, z * 14, 97) > 0.55 ? 'earthDark' : 'rockDeep'),
    ceiling: underside('brickDark', true),
    gloom: 2.8,
  },
  // Cold tiles, as the mortuary has.
  cellarEast: {
    wall: bands([0.08, 'ink'], [0.86, tiled(0.1875, 'tileDark', 'steel')], [0.9, 'ink'], [2, grubby('concreteDark', 'steel', 31, 0.55)]),
    floor: tiled(0.375, 'metalDark', 'ink', 'steel'),
    ceiling: underside('metalLight', true),
    gloom: 1.7,
  },
  mortuary: {
    wall: bands([0.08, 'steel'], [2, tiled(0.125, 'tile', 'tileDark')]),
    floor: tiled(0.25, 'sheetDark', 'metalDark', 'tileDark'),
    ceiling: panels(3, 'glass', 'metal', 'metalDark'),
    gloom: 1.7,
  },
} satisfies Record<string, Look>;

const ROOM_LOOKS: Readonly<Record<string, keyof typeof LOOKS>> = {
  'entrance-hall': 'hall',
  'waiting-room': 'waiting',
  ward: 'ward',
  pharmacy: 'pharmacy',
  'x-ray-room': 'xRay',
  'operating-theatre': 'theatre',
  records: 'records',
  mortuary: 'mortuary',
};

function lookAt(room: string, { level, x, y }: Spot): Look {
  if (room === 'front-corridor') return LOOKS[y >= 8 ? 'front' : x === 0 ? 'frontWest' : 'frontNorth'];
  if (room === 'back-corridor') return LOOKS[y > 3 && x === 8 ? 'backSouth' : x > 8 ? 'backEast' : x < 4 ? 'backWest' : 'back'];
  if (room === 'stairs') return LOOKS[level === 0 ? 'stairs' : 'cellarStairs'];
  if (room === 'basement-corridor') return LOOKS[x === 2 ? 'cellarLanding' : y === 0 ? (x === 3 ? 'cellar' : 'cellarWhite') : y === 3 ? 'cellarWest' : x > 5 ? 'cellarEast' : 'cellarBend'];
  return LOOKS[ROOM_LOOKS[room] ?? 'hall'];
}

/** One side of a tile: floor, column, row and the first letter of the side. */
const HUNG: Readonly<Record<string, Decor>> = {
  // Entrance hall.
  '0:5,10n': clock(4, 40),
  '0:8,10n': directory('Hospital', ['Ward', 'Waiting room', 'Pharmacy', 'X-ray', 'Records']),
  '0:5,12s': window, '0:7,12s': window, '0:8,12s': boarded,
  '0:5,11w': portrait, '0:8,10e': extinguisher, '0:8,12e': notices(1),

  // Front corridor, north wall from west to east.
  '0:1,8n': eyeChart, '0:2,8n': notices(2), '0:3,8n': both(handrail, radiator), '0:5,8n': both(handrail, landscape),
  '0:6,8n': directory('Ground floor', ['< Ward', '< Waiting room', 'Pharmacy >', 'X-ray >']),
  '0:7,8n': bigLetter('A', 'clothBlue', 'plasterDark'),
  '0:9,8n': seats, '0:10,8n': hatch, '0:11,8n': extinguisher,
  '0:11,8e': window, '0:11,9e': brokenWindow,
  // South wall.
  '0:0,9s': boarded, '0:1,9s': anatomy, '0:3,9s': blinds('straw', 'strawDark'), '0:4,9s': phone, '0:5,9s': crack(3),
  '0:8,9s': seascape, '0:9,9s': window, '0:10,9s': both(window, radiator), '0:11,9s': lockers({ light: 'glass', main: 'clothBlue', dark: 'clothBlueDark' }, 2),
  '0:0,8w': clock(11, 5), '0:0,9w': lockers({ light: 'straw', main: 'brass', dark: 'strawDark' }, 1),
  // The stretch that nobody looks after.
  '0:0,7w': bareBricks(5), '0:0,6w': damp(6, 'earth', 'woodDeep'), '0:0,7e': crack(8), '0:0,6e': bareBricks(9, 40, 26), '0:0,6n': boarded,
  // Towards the pharmacy.
  '0:8,7w': teeth, '0:8,6w': bigLetter('+', 'mintDark', 'sheetDark'), '0:8,7e': both(handrail, notices(4)),

  // Back corridor, from the red doors to the corner.
  '0:8,5w': bigLetter('B', 'clothRed', 'sheetDark'), '0:8,4w': brokenTiles(11, 'full'), '0:8,5e': fuses, '0:8,4e': damp(12, 'sheetDark', 'metal'),
  '0:8,3n': directory('Back wing', ['< X-ray', '< Theatre', '< Basement', 'Records >'], 'clothRedDark'),
  // North wall from west to east.
  '0:0,3n': lockers({ light: 'mint', main: 'mintDark', dark: 'leafDeep' }, 0), '0:1,3n': basins, '0:3,3n': clock(9, 20),
  '0:4,3n': films, '0:6,3n': radiation, '0:7,3n': notices(6, true),
  '0:9,3n': coats, '0:11,3n': archive(3), '0:12,3n': window,
  // South wall.
  '0:0,3s': extinguisher, '0:2,3s': smear, '0:3,3s': brokenTiles(14), '0:4,3s': radiator, '0:5,3s': blinds('sheetDark', 'metalDark'),
  '0:6,3s': hands, '0:7,3s': brokenTiles(15, 'full'), '0:9,3s': bareBricks(16, 70, 30), '0:10,3s': seats, '0:11,3s': crack(17),
  '0:0,3w': brokenWindow, '0:12,3e': boarded,
  // Down to the back door.
  '0:12,4e': brokenWindow, '0:12,5e': pipes([18, 34], true), '0:12,6e': window, '0:12,4w': damp(18, 'paperRoseDark', 'clothRedDark'), '0:12,5w': vent, '0:12,6w': crack(19),

  // Rooms.
  '0:1,10w': radiator, '0:1,11w': window, '0:1,12s': window, '0:2,12s': notices(7), '0:3,12s': window, '0:4,12s': eyeChart, '0:3,10n': clock(4, 40), '0:4,11e': teeth,
  '0:3,4n': notices(8), '0:5,4n': clock(2, 15), '0:7,5e': films, '0:7,6e': handrail, '0:2,5w': extinguisher, '0:3,7s': hands, '0:5,7s': radiator, '0:2,7w': coats,
  '0:9,5n': medicine(2), '0:10,5n': medicine(3), '0:9,7s': medicine(4), '0:10,7s': notices(9), '0:11,6e': medicine(5),
  '0:4,0n': films, '0:6,0n': radiation, '0:4,2w': films, '0:4,0w': blinds('metalDark', 'ink'), '0:6,1e': films,
  '0:1,0n': films, '0:2,0n': clock(7, 0), '0:0,1w': boarded, '0:0,2w': basins, '0:0,2s': basins, '0:3,2e': lockers({ light: 'sheet', main: 'metalLight', dark: 'metal' }, 3), '0:3,2s': brokenTiles(21),
  '0:8,2w': archive(5), '0:8,2s': archive(6), '0:9,2s': archive(7), '0:9,0n': archive(8), '0:11,2e': archive(9), '0:11,2s': notices(10),
  '0:0,4w': pipes([10]), '0:0,5w': window, '0:1,4e': fuses, '0:1,5e': bigLetter('0', 'brass', 'concreteDark'),

  // Basement: from the stairs round to the mortuary.
  '1:0,1n': damp(22, 'rockDeep', 'ink'), '1:1,1n': bigLetter('-1', 'brass', 'woodDeep'), '1:1,2e': pipes([20, 60]), '1:1,2s': crack(23), '1:0,2w': fuses,
  '1:2,1s': valve, '1:2,0n': pipes([14, 30]), '1:2,0w': lockers({ light: 'metal', main: 'steel', dark: 'ink' }, 1),
  '1:3,0n': both(pipes([14]), fuses), '1:4,0n': pipes([14, 30, 72], true), '1:5,0n': directory('Basement', ['< Stairs'], 'steel'),
  '1:2,1e': arrow(true, 'sheet', 'brickDark'), '1:3,0s': vent, '1:4,0s': crack(26),
  '1:5,0e': directory('Basement', ['Mortuary >'], 'steel'),
  '1:5,1w': valve, '1:5,1e': crack(27), '1:5,2w': pipes([20, 36, 52], true),
  '1:6,2n': extinguisher, '1:7,2n': brokenTiles(28), '1:8,2n': clock(3, 33), '1:8,2e': lockers({ light: 'sheet', main: 'sheetDark', dark: 'metalDark' }, 2),
  '1:6,2s': bigLetter('M', 'sheetDark', 'ink'), '1:7,2s': pipes([12]),
  '1:4,3n': damp(29, 'weedDark', 'weed'), '1:3,3w': pipes([10, 24, 60, 80], true), '1:4,3s': bareBricks(30), '1:5,3s': crack(31), '1:5,3e': valve,
  '1:10,3e': drawers(1), '1:10,4e': drawers(7, 3), '1:10,5e': drawers(13),
  '1:7,5s': drawers(19), '1:8,5s': drawers(25), '1:9,5s': drawers(31, 0), '1:6,3w': basins, '1:6,4w': notices(11), '1:9,3n': clock(3, 33), '1:7,3n': brokenTiles(32),
};

/** Tiles that differ from the rest of their stretch: a window beside them, or a lamp that went out. */
const GLOOM: Readonly<Record<string, number>> = {
  '0:11,8': -0.5, '0:11,9': -0.5, '0:2,8': 1, '0:2,9': 1, '0:5,3': 1.2, '0:6,3': 1.2, '0:0,3': -0.8, '0:12,3': -0.6, '0:12,6': 0.8,
  '1:4,0': 1.2, '1:5,0': 0.6, '1:3,3': 1,
};

/** What lies on the floor, over a whole tile of 128 by 128 pixels. */
const LITTER: Readonly<Record<string, (s: Sketch) => void>> = {
  '0:3,9': papers(1), '0:0,8': papers(2), '0:9,8': papers(3), '0:7,10': papers(4), '0:4,3': papers(5), '0:11,3': papers(6), '0:9,1': papers(7), '0:9,2': papers(8),
  '0:0,7': rubble(1), '0:0,6': rubble(2), '0:8,4': rubble(3), '0:7,3': rubble(4), '0:9,3': rubble(5), '1:3,0': rubble(6), '1:4,3': rubble(7),
  '0:2,3': drag, '0:3,3': drag,
};

function papers(seed: number): (s: Sketch) => void {
  return (s) => {
    for (let i = 0; i < 7; i++) {
      const [x, y] = [10 + (hash(i, seed, 1) % 96), 10 + (hash(i, seed, 2) % 96)];
      const tilt = (hash(i, seed, 3) % 9) - 4;
      s.shape([[x, y], [x + 16, y + tilt], [x + 16 - tilt, y + 21 + tilt], [x - tilt, y + 21]], 'ink');
      s.shape([[x + 1, y + 1], [x + 15, y + tilt + 1], [x + 15 - tilt, y + 20 + tilt], [x - tilt + 1, y + 20]], i % 3 ? 'paper' : 'sheet');
      for (let line = 5; line < 17; line += 4) s.line([x + 3, y + line], [x + 12, y + line + tilt / 2], 'metal');
    }
  };
}

function rubble(seed: number): (s: Sketch) => void {
  return (s) => {
    for (let i = 0; i < 16; i++) {
      const [x, y, size] = [hash(i, seed, 1) % 118, hash(i, seed, 2) % 118, 3 + (hash(i, seed, 3) % 8)];
      s.shape([[x, y + size], [x + size, y], [x + size * 2, y + size], [x + size, y + size * 1.6]], 'ink');
      s.shape([[x + 1, y + size - 1], [x + size, y], [x + size * 2 - 2, y + size - 1], [x + size, y + size * 1.3]], i % 2 ? 'rockMid' : 'rockLight');
    }
  };
}

/** Something was pulled along here, a long time ago. */
function drag(s: Sketch): void {
  s.each((x, y) => (Math.abs(y - 84 - Math.sin(x / 40) * 4) < 9 && noise(x / 20, y / 2, 41) > 0.5 ? 'earthDark' : null));
}

/** Names on the plates that stick out over doors, seen from along the corridor. */
const PLATES: Readonly<Record<string, readonly [name: string, back: ColourName, front: ColourName]>> = {
  ward: ['Ward', 'clothBlue', 'sheet'],
  glass: ['Waiting', 'brass', 'ink'],
  broken: ['Pharmacy', 'mintDark', 'sheet'],
  theatre: ['Theatre', 'leafDeep', 'mint'],
  metal: ['X-ray', 'ink', 'brass'],
  wood: ['Records', 'woodDark', 'straw'],
  stairwell: ['Stairs', 'metalLight', 'ink'],
  steel: ['Mortuary', 'sheetDark', 'ink'],
  cellar: ['Stairs', 'metalLight', 'ink'],
};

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

export interface DoorView {
  link: Link;
  edges: EdgeView[];
  /** What both sides show of it unlocked, and while it is locked. */
  unlocked: Swinging;
  locked: Swinging;
}

type Swinging = Required<Pick<EdgeView, 'leaf' | 'isSolid'>>;

export interface HospitalLook {
  /** By floor, row and column. Null where the building is solid. */
  tiles: readonly (readonly (Tile | null)[])[][];
  /** Doors that can swing, with what is drawn of them on both sides. */
  doors: readonly DoorView[];
  plates: readonly (readonly Plate[])[];
}

/** Paints every wall, floor and ceiling once. `nameOf` gives the name of a kind of room. */
export function buildHospitalLook(building: Building, nameOf: (room: string) => string): HospitalLook {
  const doors = new Map<Link, DoorView>();

  const edgeView = (spot: Spot, side: Direction, wall: Finish): EdgeView | null => {
    const edge = building.edgeAt(spot, side);
    if (edge === 'none') return null;
    const sketch = paintWall(spot, side, wall);
    HUNG[`${spot.level}:${spot.x},${spot.y}${side.charAt(0)}`]?.(sketch);
    const { look } = edge === 'wall' ? { look: '' } : edge;
    if (edge === 'wall' || !isDoorLook(look)) {
      if (look === 'entrance') paintEntrance(sketch);
      if (look === 'back-door') paintBackDoor(sketch);
      if (look === 'stairs-down' || look === 'stairs-up') paintStairs(sketch, look === 'stairs-down');
      return { frame: pictureOf(sketch), isSolid: true, openness: 0 };
    }
    // Named from the corridor only: on the way out it is clear where the door leads.
    const isNear = edge.x === spot.x && edge.y === spot.y;
    const beyond = nameOf(building.roomAt(beside(spot, side)) ?? '');
    let name = isNear || look === 'cellar' ? beyond : null;
    if (look === 'arch') name = null;
    if (look === 'wing') name = isNear ? 'Back wing' : 'Front wing';
    paintDoorway(sketch, look, name);
    const { from, to, isDouble, hasHole = false } = doorArt(look);
    const leaf = paintLeaf(look);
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
    const { wall, floor, ceiling, gloom = 0 } = lookAt(room, spot);
    const key = `${spot.level}:${spot.x},${spot.y}`;
    return {
      floor: paintFlat(spot, floor, 128, LITTER[key]),
      ceiling: paintFlat(spot, ceiling, 64),
      gloom: gloom + (GLOOM[key] ?? 0),
      edges: DIRECTIONS.map((side) => edgeView(spot, side, wall)),
    };
  };

  const tiles = building.plan.levels.map((rows, level) => rows.map((row, y) => [...row].map((_, x) => tileAt({ level, x, y }))));
  return { tiles, doors: [...doors.values()], plates: building.plan.levels.map((_, level) => platesOn(building, level)) };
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

function platesOn(building: Building, level: number): Plate[] {
  return building.plan.links.flatMap((link) => {
    const plate = PLATES[link.look];
    if (link.level !== level || !plate) return [];
    const [near, middle, far] = [plateSprite(...plate), blankPlate(11, 7, plate[1], plate[2]), blankPlate(5, 4, plate[1], plate[2])];
    // Into the corridor, which is where all links but this one are counted from.
    const out = beside({ level, x: 0, y: 0 }, link.look === 'cellar' ? link.side : turned(link.side, 2));
    const wall = beside({ level, x: 0, y: 0 }, link.side);
    return [{
      x: link.x + 0.5 + wall.x * 0.5,
      y: link.y + 0.5 + wall.y * 0.5,
      outX: out.x,
      outY: out.y,
      height: PLATE_HEIGHT,
      // The name shows once it fits in its half of a corridor. Any wider, it would seem to belong to the door at the end.
      spriteAt: (depth) => (near.width < tileWidthAt(depth) / 2 ? near : depth < 4.6 ? middle : depth < 8 ? far : null),
    }];
  });
}
