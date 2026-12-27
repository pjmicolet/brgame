import { hash, noise } from './noise.ts';
import { INK, type ColourName } from './palette.ts';

/** Original placeholder art, in palette indexes. Zero is see-through. */
export interface Sprite {
  width: number;
  height: number;
  pixels: Uint8Array;
}

/** Turn rows of characters into a sprite, using `key` to look up the colour of each. */
function fromText(rows: readonly string[], key: Readonly<Record<string, ColourName>>): Sprite {
  const width = rows[0]?.length ?? 0;
  const pixels = new Uint8Array(width * rows.length);
  rows.forEach((row, y) => {
    if (row.length !== width) throw new Error(`Sprite row ${y} is not ${width} wide: "${row}"`);
    [...row].forEach((character, x) => {
      const colour = key[character];
      if (colour) pixels[y * width + x] = INK[colour];
      else if (character !== '.') throw new Error(`Unknown sprite character "${character}"`);
    });
  });
  return { width, height: rows.length, pixels };
}

/** Compute a sprite pixel by pixel. */
function fromShape(
  width: number,
  height: number,
  ink: (x: number, y: number) => ColourName | null,
): Sprite {
  const pixels = new Uint8Array(width * height);
  for (let i = 0; i < pixels.length; i++) {
    const colour = ink(i % width, Math.floor(i / width));
    if (colour) pixels[i] = INK[colour];
  }
  return { width, height, pixels };
}

function mirrored({ width, height, pixels }: Sprite): Sprite {
  const flipped = pixels.map((_, i) => pixels[i - (i % width) + width - 1 - (i % width)] as number);
  return { width, height, pixels: flipped };
}

/** A clumpy crown on a short trunk. */
function broadleaf(seed: number): Sprite {
  const width = 15;
  return fromShape(width, 19, (x, y) => {
    const dx = (x - 7) / 7.4;
    const dy = (y - 7) / 7.4;
    const edge = dx * dx + dy * dy + (noise(x / 2.5, y / 2.5, seed) - 0.5) * 0.45;
    if (edge > 1) return y >= 13 && x >= 6 && x <= 8 ? (x === 8 ? 'hole' : 'trunk') : null;
    if (edge > 0.82) return 'leafDeep';
    const light = -dx * 0.6 - dy + (noise(x / 2, y / 2, seed + 1) - 0.5) * 1.3;
    return light > 0.45 ? 'leafLight' : light > -0.2 ? 'leaf' : 'leafDark';
  });
}

/** A tall narrow tree in ragged tiers. */
function conifer(seed: number): Sprite {
  return fromShape(13, 23, (x, y) => {
    if (y >= 20) return x === 6 || x === 7 ? 'trunk' : null;
    const tier = y < 6 ? y / 6 : y < 13 ? 0.45 + (y - 6) / 9 : 0.6 + (y - 13) / 10;
    const half = Math.min(6, tier * 5.4 + (hash(y, 0, seed) % 2) * 0.8);
    const dx = x - 6;
    if (Math.abs(dx) > half) return null;
    if (dx > half - 1 || y === 5 || y === 12 || y === 19) return 'leafDeep';
    return dx < -half * 0.35 ? 'pineLight' : dx < half * 0.3 ? 'pine' : 'pineDark';
  });
}

/** A broad crag with a sharp top, lit from the west. */
function crag(seed: number): Sprite {
  const width = 30;
  const height = 22;
  const peak = 11 + (seed % 8);
  return fromShape(width, height, (x, y) => {
    const spread = 0.5 + y * 0.5 + (y > 15 ? 2 : 0);
    const left = peak - spread - (noise(y / 4, 0, seed) - 0.3) * 6;
    const right = peak + spread + (noise(y / 4, 9, seed) - 0.3) * 6;
    if (x < left || x > right) return null;
    if (x < left + 1 || x > right - 1) return 'rockDeep';
    const ridge = peak + (noise(y / 5, 5, seed) - 0.5) * 7;
    const crack = noise((x - y * 0.7) / 2.5, (y + x * 0.4) / 5, seed + 3);
    if (x < ridge) return crack > 0.66 ? 'rockMid' : crack < 0.22 ? 'rockDark' : 'rockLight';
    return crack > 0.68 ? 'rockMid' : crack < 0.34 ? 'rockDeep' : 'rockDark';
  });
}

/** A low grassy hump that is plainly walkable. */
const MOUND = fromShape(18, 7, (x, y) => {
  const dx = (x - 8.5) / 9;
  const top = 6 * (1 - Math.sqrt(Math.max(0, 1 - dx * dx)));
  if (y < top) return null;
  if (x > 13 || y - top > 4.5) return 'moundDark';
  return y - top < 1.6 && x < 10 ? 'moundLight' : 'moundMid';
});

const STAKE = fromText(['kkk', 'rrk', 'rrk', 'llk', 'llk', 'llk', 'llk', 'llk', 'llk'], {
  k: 'ink',
  r: 'stakeRed',
  l: 'line',
});

/** Stands in for `STAKE` around a closed zone: taller and red, with two lamps flashing in turn. */
const ALARM_STAKE = fromText(
  [
    'aabbk',
    'aabbk',
    'aabbk',
    'kkkkk',
    '.rrk.',
    '.rrk.',
    '.llk.',
    '.llk.',
    '.rrk.',
    '.rrk.',
    '.llk.',
    '.llk.',
    '.rrk.',
    '.rrk.',
  ],
  { k: 'ink', a: 'lamp0', b: 'lamp1', r: 'zoneLine', l: 'line' },
);

/** An abandoned building with a hole in its roof and a boarded window. */
const LOT = fromText(
  [
    '......................',
    '................kkk...',
    '...kkkkkkkkkkkkkkwk...',
    '..krrRrrrrRrrkkrkwkk..',
    '..kRrrrrRrrkoookrrRk..',
    '.kRRRRRRRRRkooookRRRk.',
    '.krrrRrrrrrrkookrrrrk.',
    'kdRddddRdddddkkdddRddk',
    'kddddddddddddddddddddk',
    'kkkkkkkkkkkkkkkkkkkkkk',
    '.kWWWWWWWWWWWWWWWWwwk.',
    '.kWWkkkkkkWWWkkkkkwwk.',
    '.kWWkototkWWWkooookwk.',
    '.kWWkotookWWWkoooosek.',
    '.kWWkttookWWWkoooowek.',
    '.kWwkkkkkkWWwkoooowek.',
    '.kwwwwwwwwwwwkoooowek.',
    '.keeeeeeeeeeekooookek.',
    '.kkkkkkkkkkkkkkkkkkkk.',
  ],
  {
    k: 'ink',
    r: 'roof',
    R: 'roofLight',
    d: 'roofDark',
    o: 'hole',
    t: 'trunk',
    W: 'wallLight',
    w: 'wall',
    s: 'wall',
    e: 'wallDark',
  },
);

const PERSON = {
  k: 'ink',
  h: 'hair',
  H: 'hairLight',
  s: 'skin',
  S: 'skinDark',
  w: 'shirt',
  j: 'jacket',
  l: 'jacketLight',
  J: 'jacketDark',
  p: 'trousers',
  P: 'trousersDark',
  b: 'boot',
  c: 'collar',
  r: 'collarLight',
} satisfies Record<string, ColourName>;

const FRONT_BODY = [
  '.....kkkkkk.....',
  '....khhhhhhk....',
  '...khhHHHhhhk...',
  '...khHHhhhhhk...',
  '...khhhshhhhk...',
  '...khsssshshk...',
  '...khsksskshk...',
  '...kSsksskssk...',
  '....kssssSSk....',
  '.....kccrck.....',
  '....kjjwwjJk....',
  '...kjljwwjjJk...',
  '...kjljjwjjJk...',
  '...kjkljjjkJk...',
  '...kjkljjjkJk...',
  '...kskjjjJkSk...',
];
const BACK_BODY = [
  '.....kkkkkk.....',
  '....khhhhhhk....',
  '...khhHHHhhhk...',
  '...khHHhhhhhk...',
  '...khhhhhhhhk...',
  '...khhhhhhhhk...',
  '...khhhhhhhhk...',
  '...kShhhhhhSk...',
  '....khhhhhhk....',
  '.....kccrck.....',
  '....kjljjjJk....',
  '...kjljjjjjJk...',
  '...kjljjjjjJk...',
  '...kjkjjjjkJk...',
  '...kjkjjjjkJk...',
  '...kskjjjJkSk...',
];
const STANDING_LEGS = [
  '....kpppPPPk....',
  '....kpppkPPk....',
  '....kppkkPPk....',
  '....kppkkPPk....',
  '....kppkkPPk....',
  '....kbbkkbbk....',
  '....kbbkkbbk....',
  '....kkkkkkkk....',
];
const STEPPING_LEGS = [
  '....kpppPPPk....',
  '....kpppkPPk....',
  '....kppkkPPk....',
  '....kppkkbbk....',
  '....kppkkbbk....',
  '....kbbk.kk.....',
  '....kbbk........',
  '....kkkk........',
];
const SIDE_BODY = [
  '.....kkkkkk.....',
  '....khhhhhhk....',
  '...khhHHHhhhk...',
  '...khHHhhhhhk...',
  '...khhhhhhsk....',
  '...khhhsssSk....',
  '...khhhsskSk....',
  '...khhSsskssk...',
  '....khhssssk....',
  '.....kccrck.....',
  '.....kjjjwk.....',
  '....kjljjjjk....',
  '....kjljkjJk....',
  '....kjljkjJk....',
  '....kjljkjJk....',
  '....kJsskJJk....',
];
const SIDE_STANDING_LEGS = [
  '.....kppPPk.....',
  '.....kppPPk.....',
  '.....kppPPk.....',
  '.....kppPPk.....',
  '.....kppPPk.....',
  '.....kbbbbk.....',
  '.....kbbbbbk....',
  '.....kkkkkkk....',
];
const SIDE_STEPPING_LEGS = [
  '.....kppPPk.....',
  '....kPPkppk.....',
  '....kPPkkppk....',
  '...kPPk.kppk....',
  '...kPPk.kppk....',
  '...kbbk.kbbkk...',
  '...kbbk.kbbbk...',
  '....kk..kkkkk...',
];

const person = (body: readonly string[], legs: readonly string[]) =>
  fromText([...body, ...legs], PERSON);

const FRONT_STEP = person(FRONT_BODY, STEPPING_LEGS);
const BACK_STEP = person(BACK_BODY, STEPPING_LEGS);
const SIDE_STAND = person(SIDE_BODY, SIDE_STANDING_LEGS);
const SIDE_STEP = person(SIDE_BODY, SIDE_STEPPING_LEGS);

/** For each way of facing: standing, left foot forward, right foot forward. */
export const PLAYER = {
  south: [person(FRONT_BODY, STANDING_LEGS), FRONT_STEP, mirrored(FRONT_STEP)],
  north: [person(BACK_BODY, STANDING_LEGS), BACK_STEP, mirrored(BACK_STEP)],
  east: [SIDE_STAND, SIDE_STEP, SIDE_STEP],
  west: [mirrored(SIDE_STAND), mirrored(SIDE_STEP), mirrored(SIDE_STEP)],
} as const;

export const SCENERY = {
  trees: [broadleaf(11), broadleaf(23), conifer(31), broadleaf(47), conifer(53)],
  crags: [crag(60), crag(71), crag(83), crag(94)],
  mound: MOUND,
  stake: STAKE,
  alarmStake: ALARM_STAKE,
  lot: LOT,
} as const;
