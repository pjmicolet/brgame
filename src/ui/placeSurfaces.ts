import type { BuildingRoomKind, PlaceKind, RoomKind } from '../sim/index.ts';
import { hash, noise } from './noise.ts';
import type { ColourName } from './palette.ts';
import { ROOM } from './placeLayout.ts';
import type { LargeKind } from '../sim/index.ts';

/** What the walls, floors and ceilings of rooms are made of, and what lies around outdoors. */

export type Surface = 'far' | 'left' | 'right' | 'floor' | 'ceiling';

/**
 * `along` runs across the far wall, floor and ceiling, or away from the viewer on a side wall.
 * `up` is the height on a wall, or the distance away on the floor and ceiling.
 */
type Finish = (along: number, up: number, surface: Surface) => ColourName;

interface RoomLook {
  wall: Finish;
  floor: Finish;
  ceiling: Finish;
}

const mod = (value: number, size: number): number => ((value % size) + size) % size;
const isLine = (value: number, size: number, thickness: number): boolean => mod(value, size) < thickness;
const cell = (value: number, size: number): number => Math.floor(value / size);
const isChecked = (x: number, y: number, size: number): boolean =>
  mod(cell(x, size) + cell(y, size), 2) === 0;

/** Boards running away from the viewer, with staggered ends. */
const boards =
  (light: ColourName, main: ColourName, gap: ColourName): Finish =>
  (x, z) => {
    const board = cell(x, 0.2);
    if (isLine(x, 0.2, 0.014) || isLine(z + mod(board * 0.37, 0.9), 0.9, 0.02)) return gap;
    return noise(x * 40, z * 3, board) > 0.62 || board % 3 === 0 ? light : main;
  };

const tiles =
  (main: ColourName, other: ColourName, size: number, gap?: ColourName): Finish =>
  (x, y) => {
    if (gap && (isLine(x, size, 0.013) || isLine(y, size, 0.013))) return gap;
    return isChecked(x, y, size) ? main : other;
  };

/** Panels with long lights in them, as in shops and offices. */
const lights: Finish = (x, z) => {
  if (Math.abs(Math.abs(x) - 0.5) < 0.1 && mod(z, 0.6) > 0.14) return 'sheet';
  return isLine(x, 0.35, 0.014) || isLine(z, 0.35, 0.02) ? 'metal' : 'sheetDark';
};
const plain =
  (main: ColourName, edge: ColourName): Finish =>
  (x, z) =>
    Math.abs(x) > ROOM.half - 0.06 || z > ROOM.far - 0.08 ? edge : main;
const beams =
  (main: ColourName, beam: ColourName): Finish =>
  (_, z) =>
    mod(z, 0.42) < 0.12 ? beam : main;

const isCross = (x: number, y: number, size: number): boolean =>
  (Math.abs(x) < size && Math.abs(y) < size / 3) || (Math.abs(y) < size && Math.abs(x) < size / 3);

const ORDINARY: Readonly<Record<BuildingRoomKind, RoomLook>> = {
  'living-room': {
    wall: (x, y) => {
      if (y < 0.08) return y > 0.07 ? 'woodLight' : 'woodDark';
      if (y > 1.17) return y > 1.2 ? 'woodLight' : 'woodDark';
      return isLine(x, 0.16, 0.08) ? 'paperGreen' : 'paperGreenDark';
    },
    floor: (x, z, surface) => {
      const [across, away] = [Math.abs(x) / 0.62, Math.abs(z - 1.56) / 0.34];
      if (across > 1 || away > 1) return boards('woodLight', 'wood', 'woodDark')(x, z, surface);
      if (across > 0.92 || away > 0.86) return 'brass';
      return across + away < 0.55 || Math.abs(across + away - 0.85) < 0.08 ? 'brass' : 'clothRedDark';
    },
    ceiling: plain('plaster', 'plasterDark'),
  },
  kitchen: {
    wall: (x, y) => {
      if (y < 0.56) return tiles('tileLight', 'tileLight', 0.14, 'tile')(x, y, 'far');
      if (y < 0.61) return 'clothBlue';
      return y > 1.18 ? 'plasterDark' : 'plaster';
    },
    floor: tiles('tileLight', 'clothBlueDark', 0.23),
    ceiling: plain('sheet', 'plasterDark'),
  },
  bedroom: {
    wall: (x, y) => {
      if (y < 0.08 || y > 1.18) return 'woodDark';
      const [u, v] = [mod(x + (cell(y, 0.14) % 2) * 0.09, 0.18) - 0.09, mod(y, 0.14) - 0.07];
      return Math.abs(u) + Math.abs(v) < 0.028 ? 'sheet' : 'paperRose';
    },
    floor: (x, z) => {
      if (Math.abs(x) > 1.02) return 'woodDark';
      return noise(x * 60, z * 40, 3) > 0.6 ? 'clothBlue' : 'clothBlueDark';
    },
    ceiling: plain('plaster', 'paperRoseDark'),
  },
  'shop-floor': {
    wall: (x, y) => {
      if (y < 0.07) return 'metalDark';
      // A painted band, with prices on cards under it.
      if (y > 1.02 && y < 1.17) return isLine(x + y, 0.16, 0.07) ? 'brass' : 'clothRed';
      return y > 1.17 ? 'sheetDark' : 'paper';
    },
    floor: tiles('plaster', 'plasterDark', 0.36, 'wood'),
    ceiling: lights,
  },
  storeroom: {
    wall: (x, y) => {
      if (isLine(y, 0.2, 0.016)) return 'woodDeep';
      const board = cell(y, 0.2);
      if (isLine(x + board * 0.41, 1.1, 0.02)) return 'woodDeep';
      return noise(x * 4, y * 50, board) > 0.6 ? 'wood' : 'woodDark';
    },
    floor: (x, z) => (noise(x * 14, z * 9, 5) > 0.68 ? 'concreteDark' : 'concrete'),
    ceiling: beams('woodDeep', 'woodDark'),
  },
  'waiting-room': {
    wall: (x, y, surface) => {
      if (surface === 'far' && isCross(x, y - 1.13, 0.08)) return 'fruit';
      if (y < 0.06) return 'mintDark';
      if (y < 0.5) return 'mint';
      return y < 0.55 ? 'mintDark' : 'sheet';
    },
    floor: tiles('sheet', 'mint', 0.2),
    ceiling: lights,
  },
  ward: {
    wall: (x, y, surface) => {
      if (surface === 'far' && isCross(x, y - 1.13, 0.08)) return 'fruit';
      if (y > 0.92) return 'sheet';
      if (y > 0.88) return 'clothBlue';
      return tiles('sheet', 'tileLight', 0.15, 'tile')(x, y, surface);
    },
    floor: (x, z) => (isLine(x, 0.5, 0.012) || isLine(z, 0.5, 0.018) ? 'tileDark' : 'tile'),
    ceiling: lights,
  },
  office: {
    wall: (x, y, surface) => {
      const fromClock = Math.hypot(x, y - 1.12);
      if (surface === 'far' && fromClock < 0.09) {
        return fromClock > 0.07 ? 'ink' : Math.abs(x) < 0.012 && y > 1.12 ? 'ink' : 'sheet';
      }
      if (y < 0.42) return isLine(x, 0.28, 0.03) || y < 0.06 || y > 0.38 ? 'woodDark' : 'wood';
      return y > 1.18 ? 'plasterDark' : 'plaster';
    },
    floor: (x, z) => (noise(x * 50, z * 34, 6) > 0.55 ? 'mintDark' : 'leafDark'),
    ceiling: lights,
  },
  workshop: {
    wall: (x, y) => {
      const course = cell(y, 0.09);
      if (isLine(y, 0.09, 0.014) || isLine(x + (course % 2) * 0.12, 0.24, 0.014)) return 'mortar';
      return hash(cell(x + (course % 2) * 0.12, 0.24), course, 4) % 4 === 0 ? 'brickDark' : 'brick';
    },
    floor: (x, z) => {
      const stain = noise(x * 3 + 5, z * 3, 8);
      if (stain > 0.72) return 'metalDark';
      return isLine(z, 0.7, 0.02) || noise(x * 20, z * 14, 7) > 0.72 ? 'concreteDark' : 'concrete';
    },
    ceiling: beams('steel', 'metal'),
  },
};

/** The large places borrow from other buildings until they have art of their own. Only the hospital gets red crosses. */
const LOOKS: Readonly<Record<Exclude<RoomKind, 'outdoors'>, RoomLook>> = {
  ...ORDINARY,
  'entrance-hall': ORDINARY['waiting-room'],
  'front-corridor': ORDINARY['waiting-room'],
  pharmacy: ORDINARY.ward,
  'back-corridor': ORDINARY['waiting-room'],
  'x-ray-room': ORDINARY.ward,
  'operating-theatre': ORDINARY.ward,
  records: ORDINARY.office,
  stairs: ORDINARY.storeroom,
  'basement-corridor': ORDINARY.storeroom,
  mortuary: ORDINARY.ward,
  'mine-entrance': ORDINARY.storeroom,
  gallery: ORDINARY.storeroom,
  'lift-cage': ORDINARY.workshop,
  'changing-room': ORDINARY.workshop,
  'explosives-store': ORDINARY.storeroom,
  'old-workings': ORDINARY.workshop,
  gatehouse: ORDINARY.office,
  'turbine-hall': ORDINARY.workshop,
  'boiler-room': ORDINARY.workshop,
  'control-room': ORDINARY.office,
  'testing-room': ORDINARY.office,
  'tool-store': ORDINARY.workshop,
  porch: ORDINARY.storeroom,
  'keepers-kitchen': ORDINARY.kitchen,
  'keepers-bedroom': ORDINARY.bedroom,
  'watch-room': ORDINARY.office,
  'lamp-room': ORDINARY['living-room'],
  'oil-store': ORDINARY.storeroom,
  dunes: ORDINARY.storeroom,
  'harbour-gate': ORDINARY.office,
  'harbour-yard': ORDINARY.workshop,
  'harbour-store': ORDINARY.storeroom,
  'boat-shed': ORDINARY.workshop,
  barracks: ORDINARY.bedroom,
  quay: ORDINARY.workshop,
};

export function roomInk(kind: Exclude<RoomKind, 'outdoors'>, surface: Surface, along: number, up: number): ColourName {
  const look = LOOKS[kind];
  const finish = surface === 'floor' ? look.floor : surface === 'ceiling' ? look.ceiling : look.wall;
  return finish(along, up, surface);
}

export type WildKind = Exclude<PlaceKind, 'house' | 'shop' | 'clinic' | 'workshop' | 'farmhouse' | LargeKind>;

interface WildLook {
  /** Row of the view where the ground begins. */
  edge: number;
  /** What rises behind the clearing. Pixels of the view, from its top left. */
  behind: (x: number, y: number) => ColourName;
  ground: Finish;
}

const sky = (x: number, y: number): ColourName => {
  if (noise(x / 26, y / 6, 201) * 0.7 + noise(x / 7, y / 3, 202) * 0.3 > 0.63) return 'cloud';
  return y < 14 || (y < 24 && (x + y) % 2 === 0) ? 'skyHigh' : 'skyLow';
};

const speckled =
  (light: ColourName, main: ColourName, dark: ColourName, seed: number): Finish =>
  (x, z) => {
    const grain = noise(x * 34, z * 17, seed) * 0.6 + noise(x * 6, z * 5, seed + 1) * 0.4;
    return grain > 0.62 ? light : grain > 0.38 ? main : dark;
  };

/** Trunks at three distances under a roof of leaves. */
const woods =
  (seed: number, canopy: number): WildLook['behind'] =>
  (x, y) => {
    const leaves = canopy + noise(x / 13, seed, seed) * 20;
    if (y < leaves) {
      const light = noise(x / 4, y / 3, seed + 1);
      return light > 0.68 ? 'leaf' : light > 0.4 ? 'leafDark' : 'leafDeep';
    }
    for (const [i, { every, width, tone, lit }] of TRUNKS.entries()) {
      const column = Math.floor(x / every);
      const offset = hash(column, i, seed) % (every - width);
      const across = x - column * every - offset;
      if (across >= 0 && across < width) return across < width / 3 ? lit : tone;
    }
    return noise(x / 5, y / 4, seed + 2) > 0.55 ? 'leafDark' : 'leafDeep';
  };
const TRUNKS = [
  { every: 47, width: 10, tone: 'trunk', lit: 'wood' },
  { every: 23, width: 5, tone: 'woodDeep', lit: 'trunk' },
  { every: 11, width: 2, tone: 'pineDark', lit: 'pineDark' },
] as const satisfies readonly { every: number; width: number; tone: ColourName; lit: ColourName }[];

/** A rounded skyline of trees over a line. */
const isTreeline = (x: number, y: number, base: number, tall: number, seed: number): boolean =>
  y > base - tall * (0.4 + noise(x / 9, 0, seed) * 0.6) && y <= base;

const WILDS: Readonly<Record<WildKind, WildLook>> = {
  forest: { edge: 62, behind: woods(211, 16), ground: speckled('leaf', 'leafFloor', 'leafFloorDark', 221) },
  cache: {
    edge: 66,
    behind: (x, y) => {
      // Closed in by branches on both sides.
      const wall = 46 + noise(y / 9, 1, 231) * 30;
      if (Math.min(x, 239 - x) < wall || y < 26 + noise(x / 11, 2, 231) * 14) {
        const light = noise(x / 3.5, y / 3, 232);
        return light > 0.7 ? 'weed' : light > 0.42 ? 'leafDark' : 'leafDeep';
      }
      return woods(233, 20)(x, y);
    },
    ground: speckled('earth', 'earthDark', 'leafFloorDark', 234),
  },
  field: {
    edge: 60,
    behind: (x, y) => {
      if (y < 40) return isTreeline(x, y, 40, 11, 241) ? 'leafDark' : sky(x, y);
      // A crop standing taller than the grass.
      const top = 42 + noise(x / 2, 0, 242) * 7;
      if (y < top) return 'leafDark';
      const stalk = hash(x, y >> 3, 243) % 5;
      return stalk === 0 ? 'straw' : stalk < 3 ? 'strawDark' : 'weed';
    },
    ground: speckled('grassLight', 'grass', 'grassDark', 244),
  },
  beach: {
    edge: 56,
    behind: (x, y) => {
      if (y < 34) return sky(x, y);
      if (y > 51 + noise(x / 15, 1, 251) * 4) return noise(x / 4, y, 252) > 0.45 ? 'foam0' : 'shallows';
      if (hash(x >> 3, y, 253) % 9 === 0) return 'foam0';
      return y > 46 ? 'shallows' : 'sea';
    },
    ground: (x, z) => (z > 2.9 ? 'sandWet' : speckled('sandLight', 'sand', 'sandDark', 254)(x, z, 'floor')),
  },
  hill: {
    edge: 58,
    behind: (x, y) => {
      const ridge = 20 + noise(x / 38, 0, 261) * 22 + noise(x / 5, 1, 261) * 4;
      if (y < ridge) return sky(x, y);
      const rock = noise((x + y) / 9, y / 13, 262);
      if (rock > 0.68) return 'rockMid';
      if (rock > 0.62) return 'rockDark';
      return noise(x / 5, y / 3, 263) > 0.55 ? 'hillDark' : 'hill';
    },
    ground: speckled('hillLight', 'hill', 'hillDark', 264),
  },
  'food-source': {
    edge: 60,
    behind: (x, y) => {
      if (y < 60 && y > 44) {
        const trunk = mod(x + 9, 34);
        if (trunk < 4) return 'trunk';
        return y > 54 ? 'grassDark' : 'leafDeep';
      }
      // Rows of round trees.
      const dx = (mod(x + 9, 34) - 2 > 15 ? mod(x + 9, 34) - 36 : mod(x + 9, 34) - 2) / 18;
      const dy = (y - 36) / 14;
      if (dx * dx + dy * dy + noise(x / 3, y / 3, 271) * 0.4 > 1.15) return sky(x, y);
      if (hash(x >> 1, y >> 1, 272) % 23 === 0) return 'fruit';
      const light = noise(x / 3, y / 3, 273) - dy * 0.4;
      return light > 0.65 ? 'leafLight' : light > 0.35 ? 'leaf' : 'leafDark';
    },
    ground: speckled('grassLight', 'grass', 'leaf', 274),
  },
};

export const wildLook = (kind: WildKind): WildLook => WILDS[kind];
