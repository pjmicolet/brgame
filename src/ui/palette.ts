/**
 * All world art is drawn in palette indexes, as on 16-bit consoles. Night, haze and moving water
 * are done by changing what the indexes stand for, never by redrawing the art.
 */

/** Day colour, and night colour where the general night tint would be hard to read. */
type Swatch = readonly [day: number, night?: number];

const SWATCHES = {
  /** Index 0: never drawn. */
  clear: [0x000000],
  ink: [0x181018, 0x04040c],

  sea: [0x2868a8, 0x0c1c48],
  shallows: [0x3c8cbc, 0x143060],
  /** Wave and foam entries take turns being visible. See `CYCLES`. */
  wave0: [0x2868a8, 0x0c1c48],
  wave1: [0x2868a8, 0x0c1c48],
  wave2: [0x2868a8, 0x0c1c48],
  foam0: [0xf0f8f8, 0x90a8d0],
  foam1: [0xf0f8f8, 0x90a8d0],

  sand: [0xe8d098],
  sandDark: [0xd0b078],
  sandLight: [0xf8e8b8],
  sandWet: [0xa08058],

  grass: [0x58a840],
  grassDark: [0x409038],
  grassLight: [0x80c050],
  tuft: [0x287030],

  leafFloor: [0x2c6838],
  leafFloorDark: [0x205030],

  hill: [0xa0a048],
  hillDark: [0x848438],
  hillLight: [0xc0b860],
  moundLight: [0xd0c870],
  moundMid: [0xa8a04c],
  moundDark: [0x706c30],

  scree: [0x786860],
  screeDark: [0x605048],
  rockLight: [0xe0d0b8, 0x8890b8],
  rockMid: [0xa89080],
  rockDark: [0x685058],
  rockDeep: [0x403040],

  line: [0xf8f0d8, 0xb0b8d8],
  lineDark: [0x485030],
  /** Boundary of a zone that is closed now, and the lamps on its stakes. */
  zoneLine: [0xf82828, 0xf83840],
  lamp0: [0x701018, 0x500818],
  lamp1: [0x701018, 0x500818],
  /** Marks on the ground around the tile the player stands on. */
  tileMark: [0xf8f8f8, 0xc0c8f0],
  tileBlocked: [0xe83030, 0xe04050],
  stakeRed: [0xd84038, 0xa03850],

  leafLight: [0x70b848],
  leaf: [0x389040],
  leafDark: [0x186838],
  leafDeep: [0x104030],
  pineLight: [0x509868],
  pine: [0x287050],
  pineDark: [0x184840],
  trunk: [0x503828],

  roofLight: [0xd87850, 0x885870],
  roof: [0xb04838, 0x683850],
  roofDark: [0x783030],
  wallLight: [0xe8e0d0, 0x8088b0],
  wall: [0xb8a898, 0x586088],
  wallDark: [0x807070],
  concreteLight: [0xd8dce0, 0x7880a8],
  concrete: [0xa8b0b8, 0x505c88],
  concreteDark: [0x707880, 0x384068],
  steel: [0x485868, 0x283058],
  wire: [0x889098, 0x606890],
  fruit: [0xe03850, 0x904068],

  hole: [0x201820],

  hairLight: [0x685048, 0x504868],
  hair: [0x382830, 0x282440],
  skin: [0xf0b890, 0xa08898],
  skinDark: [0xc08068, 0x786078],
  shirt: [0xf0f0f0, 0xa0a8d0],
  jacketLight: [0x5878c0, 0x4860a8],
  jacket: [0x384f98, 0x304080],
  jacketDark: [0x283468, 0x202850],
  trousers: [0x686070, 0x484868],
  trousersDark: [0x484050, 0x303050],
  boot: [0x503028, 0x382838],
  collar: [0xc8d0d8, 0x98a0c0],
  collarLight: [0xf82828, 0xf82828],

  /** Inside places, and things seen from close by. */
  skyHigh: [0x5c98d8, 0x060a20],
  skyLow: [0xb8dce8, 0x142048],
  cloud: [0xe0f0f8, 0x1c2850],
  woodLight: [0xc89058],
  wood: [0xa06838],
  woodDark: [0x704424],
  woodDeep: [0x402818],
  plaster: [0xd8c8a0],
  plasterDark: [0xb8a47c],
  paperGreen: [0x88a078],
  paperGreenDark: [0x728a68],
  paperRose: [0xc8989c],
  paperRoseDark: [0xb0787c],
  tileLight: [0xd4e4e4],
  tile: [0xa4c0c8],
  tileDark: [0x6c90a0],
  mint: [0x90c0a8],
  mintDark: [0x5c9078],
  brick: [0x9c5840],
  brickDark: [0x70402c],
  mortar: [0xb09080],
  clothRed: [0xb03c48],
  clothRedDark: [0x7c2838],
  clothBlue: [0x5474b0],
  clothBlueDark: [0x384c80],
  sheet: [0xf0f0f4],
  sheetDark: [0xb4b8cc],
  metalLight: [0xd0d8e0],
  metal: [0x909cac],
  metalDark: [0x586474],
  brass: [0xe8c058],
  paper: [0xf4ecd4],
  sleepMark: [0xf4f4ff, 0xf4f4ff],
  glass: [0x98ccf0, 0x283c70],
  earth: [0x7c5438],
  earthDark: [0x503420],
  straw: [0xe0c060],
  strawDark: [0xa88838],
  weed: [0x506828],
  weedDark: [0x344818],
  water: [0x58a0d0, 0x183468],
} satisfies Record<string, Swatch>;

export type ColourName = keyof typeof SWATCHES;

const NAMES = Object.keys(SWATCHES) as ColourName[];
const COLOURS: readonly Swatch[] = Object.values(SWATCHES);

/** Palette index of each colour. */
export const INK = Object.fromEntries(NAMES.map((name, index) => [name, index])) as Record<
  ColourName,
  number
>;

/** Groups of entries where one at a time, in turn, shows the second colour. */
const CYCLES: readonly { inks: readonly number[]; day: number; night: number }[] = [
  { inks: [INK.wave0, INK.wave1, INK.wave2], day: 0x5090c8, night: 0x203870 },
  { inks: [INK.foam0, INK.foam1], day: 0x90c8e0, night: 0x4868a0 },
  { inks: [INK.lamp0, INK.lamp1], day: 0xf8f860, night: 0xf8f860 },
];
/** Frames before the cycles above repeat. */
export const CYCLE_FRAMES = 6;

export const HAZE_LEVELS = 16;
export const PALETTE_SIZE = 256;

interface Air {
  haze: number;
  skyTop: number;
  /** Depths, in ground pixels, where haze begins and where it hides everything. */
  hazeFrom: number;
  hazeTo: number;
}

const DAY: Air = { haze: 0xb8dce8, skyTop: 0x4888d0, hazeFrom: 260, hazeTo: 900 };
const NIGHT: Air = { haze: 0x101c40, skyTop: 0x040818, hazeFrom: 150, hazeTo: 480 };

export interface Palette {
  /** Packed pixels for canvas image data: `lookup[level * PALETTE_SIZE + index]`. */
  lookup: Uint32Array;
  /** Packed sky colour from the top of the sky (0) to the horizon (1). */
  sky: (height: number) => number;
  /** Null while it is too light to see stars. */
  star: number | null;
  hazeFrom: number;
  hazeTo: number;
}

/** `night` runs from 0 for day to 1 for night. `frame` counts through `CYCLE_FRAMES`. */
export function createPalette(night: number, frame: number): Palette {
  const base = COLOURS.map(([day, dark]) => mix(day, dark ?? tintForNight(day), night));
  for (const cycle of CYCLES) {
    const ink = cycle.inks[frame % cycle.inks.length] as number;
    base[ink] = mix(cycle.day, cycle.night, night);
  }

  const haze = mix(DAY.haze, NIGHT.haze, night);
  const skyTop = mix(DAY.skyTop, NIGHT.skyTop, night);
  const lookup = new Uint32Array((HAZE_LEVELS + 1) * PALETTE_SIZE);
  for (let level = 0; level <= HAZE_LEVELS; level++) {
    base.forEach((colour, index) => {
      lookup[level * PALETTE_SIZE + index] = pack(mix(colour, haze, level / HAZE_LEVELS));
    });
  }
  return {
    lookup,
    sky: (height) => pack(mix(skyTop, haze, height)),
    star: night > 0.5 ? pack(mix(skyTop, 0xc0c8f0, night)) : null,
    hazeFrom: DAY.hazeFrom + (NIGHT.hazeFrom - DAY.hazeFrom) * night,
    hazeTo: DAY.hazeTo + (NIGHT.hazeTo - DAY.hazeTo) * night,
  };
}

/** From 0 in clear air to `HAZE_LEVELS` where nothing shows through. */
export function hazeLevel({ hazeFrom, hazeTo }: Palette, depth: number): number {
  const amount = (depth - hazeFrom) / (hazeTo - hazeFrom);
  return Math.round(Math.min(1, Math.max(0, amount)) * HAZE_LEVELS);
}

function tintForNight(colour: number): number {
  const [red, green, blue] = split(colour);
  return join(red * 0.34 + 4, green * 0.46 + 8, blue * 0.5 + 34);
}

function mix(from: number, to: number, amount: number): number {
  const [r1, g1, b1] = split(from);
  const [r2, g2, b2] = split(to);
  return join(r1 + (r2 - r1) * amount, g1 + (g2 - g1) * amount, b1 + (b2 - b1) * amount);
}

const split = (c: number): [number, number, number] => [(c >> 16) & 255, (c >> 8) & 255, c & 255];
const join = (r: number, g: number, b: number): number =>
  (Math.round(r) << 16) | (Math.round(g) << 8) | Math.round(b);

/** To an opaque little-endian RGBA pixel, at five bits per channel like the consoles of the time. */
export function pack(colour: number): number {
  const [red, green, blue] = split(colour).map((c) => (c & 0xf8) | (c >> 5)) as [
    number,
    number,
    number,
  ];
  return ((255 << 24) | (blue << 16) | (green << 8) | red) >>> 0;
}

export const SHADE_LEVELS = 12;

/**
 * Colours for the inside of a place: `lookup[level * PALETTE_SIZE + index]`, where each level is
 * darker than the one before. Unlike haze outdoors, the dark is what hides things here.
 */
export function createRoomPalette(night: number): Uint32Array {
  const lookup = new Uint32Array((SHADE_LEVELS + 1) * PALETTE_SIZE);
  for (let level = 0; level <= SHADE_LEVELS; level++) {
    COLOURS.forEach(([day, dark], index) => {
      const colour = mix(day, dark ?? tintForNight(day), night);
      lookup[level * PALETTE_SIZE + index] = pack(mix(colour, 0x04040c, level / SHADE_LEVELS));
    });
  }
  return lookup;
}
