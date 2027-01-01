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
export function fromShape(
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

/** The hospital: white, with a raised middle that carries a red cross, and two rows of windows. */
const HOSPITAL = fromShape(40, 31, (x, y) => {
  const inMiddle = x >= 13 && x <= 26;
  if (inMiddle && y < 12) {
    if (y === 0 || x === 13 || x === 26) return 'ink';
    const across = Math.abs(x - 19.5);
    const down = Math.abs(y - 6);
    return (across < 2 && down <= 4) || (across < 5 && down <= 1) ? 'stakeRed' : 'sheet';
  }
  if (y < 10) return null;
  if (x === 0 || x === 39 || y === 10 || y === 30) return 'ink';
  if (y < 13) return 'concreteDark';
  // The way in, under a red board.
  if (inMiddle && y >= 21) {
    if (y < 23) return 'stakeRed';
    return x === 13 || x === 26 ? 'wallLight' : x === 19 || x === 20 || y === 23 ? 'ink' : 'hole';
  }
  const inWindowRow = (y >= 15 && y <= 18) || (y >= 23 && y <= 26);
  if (inWindowRow && x % 6 >= 2 && x % 6 <= 4 && x < 38) return 'hole';
  return x > 33 ? 'wall' : 'wallLight';
});

/** The mine: a timbered mouth in a heap of rock, under a winding tower with its wheel. */
const MINE = fromShape(42, 33, (x, y) => {
  // The tower: two legs that lean together, with braces, and the wheel on top.
  const wheel = Math.hypot(x - 30, y - 5);
  if (wheel < 5.2) return wheel > 3.8 || x === 30 || y === 5 ? 'ink' : null;
  const lean = (y - 6) * 0.24;
  if (y >= 6 && y < 27 && (Math.abs(x - (28 - lean)) < 1.2 || Math.abs(x - (32 + lean)) < 1.2)) return 'trunk';
  if ((y === 12 || y === 19) && x > 28 - lean && x < 32 + lean) return 'woodDark';
  // The way in: a black opening framed by heavy timber.
  if (x >= 8 && x <= 21 && y >= 19) {
    if (y < 22) return y === 19 ? 'ink' : 'woodLight';
    if (x < 11 || x > 18) return x === 8 || x === 21 ? 'ink' : 'wood';
    return 'hole';
  }
  const top = 14 + Math.abs(x - 17) * 0.45 + noise(x / 4, 1, 71) * 4;
  if (y < top) return null;
  if (y < top + 1 || y === 32) return 'ink';
  if (noise(x / 3, y / 3, 72) > 0.55) return 'rockDark';
  return x < 17 ? 'rockLight' : 'rockMid';
});

/** The power station: a long brick block with two tall chimneys. */
const POWER_STATION = fromShape(44, 36, (x, y) => {
  for (const left of [7, 19]) {
    if (x >= left && x < left + 6 && y < 19) {
      if (x === left || x === left + 5 || y === 0) return 'ink';
      if ((y >= 3 && y <= 5) || (y >= 9 && y <= 11)) return 'sheet';
      return x > left + 3 ? 'concreteDark' : 'concrete';
    }
  }
  if (y < 18) return null;
  if (x === 0 || x === 43 || y === 18 || y === 35) return 'ink';
  if (y < 21) return 'steel';
  // Tall narrow windows, and a wide way in.
  if (x >= 31 && x <= 39 && y >= 27) return y === 27 || x === 31 || x === 39 ? 'ink' : 'steel';
  if (y >= 23 && y <= 31 && x < 29 && x % 7 >= 3 && x % 7 <= 4) return 'brass';
  return y % 3 === 0 || x > 40 ? 'brickDark' : 'brick';
});

/** The lighthouse: a tall tower striped red and white, with its lamp on top. */
const LIGHTHOUSE = fromShape(20, 46, (x, y) => {
  const dx = x - 9.5;
  // The roof and the lamp under it.
  if (y < 5) {
    if (Math.abs(dx) >= y + 1) return null;
    return Math.abs(dx) > y - 0.5 || y === 0 ? 'ink' : 'roof';
  }
  if (y < 11) {
    if (Math.abs(dx) > 5) return null;
    return Math.abs(dx) > 4 || y === 5 || x === 9 ? 'ink' : 'brass';
  }
  if (y < 13) return Math.abs(dx) < 8 ? 'ink' : null;
  const half = 4.5 + ((y - 13) * 4) / 32;
  if (Math.abs(dx) > half) return null;
  if (Math.abs(dx) > half - 1 || y === 45) return 'ink';
  if (y >= 38 && Math.abs(dx) < 2.5) return 'hole';
  const isRed = Math.floor((y - 13) / 7) % 2 === 0;
  if (dx > half - 3) return isRed ? 'roofDark' : 'sheetDark';
  return isRed ? 'stakeRed' : 'sheet';
});

/** The organisers' base: a big concrete block with barred windows, a flag and a wire fence. */
const BASE = fromShape(58, 38, (x, y) => {
  const wing = x < 14 ? x : x >= 44 ? 57 - x : null;
  if (wing !== null) {
    if (y < 19) return null;
    if (wing % 7 === 0) return 'ink';
    if (y === 19 || y === 37) return 'steel';
    return (x + y) % 4 === 0 || (x - y + 40) % 4 === 0 ? 'wire' : null;
  }
  const across = x - 14;
  if (y < 10) {
    if (across === 5) return 'ink';
    if (across > 5 && across < 14 && y > 0 && y < 6) return y === 3 ? 'line' : 'zoneLine';
    return null;
  }
  if (across === 0 || across === 29 || y === 10 || y === 37) return 'ink';
  if (y < 14) return y === 13 ? 'concreteDark' : 'concreteLight';
  const inWindowRow = y >= 17 && y <= 21;
  if (inWindowRow && across >= 3 && across <= 26 && across % 8 >= 3) {
    return across % 2 === 0 ? 'steel' : 'hole';
  }
  if (y >= 25 && across >= 9 && across <= 20) {
    if (y === 25 || across === 9 || across === 20) return 'ink';
    if (y === 26 || y === 27) return (across + y) % 4 < 2 ? 'line' : 'zoneLine';
    return across === 14 || across === 15 ? 'ink' : 'steel';
  }
  return across > 24 ? 'concreteDark' : across < 5 ? 'concreteLight' : 'concrete';
});

/** Two crates half hidden under branches. */
const CACHE = fromText(
  [
    '......kkkkkk....',
    '...ggkttttttk...',
    '..gGgkTTTTTTk.g.',
    '.ggkkkkkkkkkkgG.',
    '.gktttttkttttkg.',
    '..kTttTTkTttTkgg',
    '..kttttTkttttkG.',
    '.gkTTTTTkTTTTkg.',
    'gGkkkkkkkkkkkkgg',
    '.gg.g......g.gg.',
  ],
  { k: 'ink', t: 'sandDark', T: 'trunk', g: 'leafDark', G: 'leafLight' },
);

/** A low bush heavy with fruit. */
const FOOD = fromText(
  [
    '.....dddd.......',
    '...ddllllddd....',
    '..dllgglrggld...',
    '.dlgrgggggglgd..',
    '.dlggglggrggggd.',
    'dlggrggggggglrgd',
    'dgggggglggrggggd',
    'dgrgglggggggrgDd',
    '.dgggggrgggggDd.',
    '..dDDgggDDgDDd..',
    '...ddddddddd....',
  ],
  { d: 'leafDeep', D: 'leafDark', g: 'leaf', l: 'leafLight', r: 'fruit' },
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

/** For each way of facing: standing, left foot forward, right foot forward. */
function walkingPerson(key: Readonly<Record<string, ColourName>>) {
  const person = (body: readonly string[], legs: readonly string[]) => fromText([...body, ...legs], key);
  const front = person(FRONT_BODY, STEPPING_LEGS);
  const back = person(BACK_BODY, STEPPING_LEGS);
  const side = person(SIDE_BODY, SIDE_STANDING_LEGS);
  const sideStep = person(SIDE_BODY, SIDE_STEPPING_LEGS);
  return {
    south: [person(FRONT_BODY, STANDING_LEGS), front, mirrored(front)],
    north: [person(BACK_BODY, STANDING_LEGS), back, mirrored(back)],
    east: [side, sideStep, sideStep],
    west: [mirrored(side), mirrored(sideStep), mirrored(sideStep)],
  } as const;
}

export const PLAYER = walkingPerson(PERSON);

/** Flat on a mat, head to the left, eyes shut. */
const SLEEPER = [
  '...kkkk.................',
  '..khhhhk................',
  '.khhssssk.kkkkkkkkk.....',
  '.khhsssskcjllllllljkkkk.',
  '.khhskksrcjjjjjjjjjpppbk',
  '.khhsssskcjjjjjjjjjpppbk',
  '..khssssk.kJJJJJJJJPPPbk',
  'mmmkkkkkmmmkkkkkkkkkkkkm',
  'MMMMMMMMMMMMMMMMMMMMMMMM',
];

export interface PersonColours {
  clothes: readonly [ColourName, ColourName, ColourName];
  trousers: readonly [ColourName, ColourName, ColourName];
  hair: readonly [ColourName, ColourName, ColourName];
}

/** Someone small as on the map, in clothes of their own: walking about, or asleep with the head to either side. */
export function smallPerson({ clothes, trousers, hair }: PersonColours) {
  const key: Record<string, ColourName> = {
    ...PERSON,
    H: hair[0], h: hair[1],
    l: clothes[0], j: clothes[1], J: clothes[2],
    p: trousers[0], P: trousers[1],
  };
  const headLeft = fromText(SLEEPER, { ...key, m: 'straw', M: 'strawDark' });
  return { walking: walkingPerson(key), asleep: { west: headLeft, east: mirrored(headLeft) } };
}

/** Over whoever sleeps. Its colour is the same by night, so that it stands out. */
export const SLEEP_MARK = fromText(
  ['zzzzz.', '.kkzkk', '..zk..', '.zk...', 'zzzzz.', '.kkkkk'],
  { k: 'ink', z: 'sleepMark' },
);

/** A weathered stone with a cross cut into it, on a little heaped earth. */
const TOMBSTONE = fromText(
  [
    '...kkkk...',
    '..kLLLLk..',
    '.kLLddLLk.',
    '.kLddddck.',
    '.kLLddcck.',
    '.kLLddcck.',
    '.kLccccck.',
    '.kLccccck.',
    '.kccccccDk',
    'mmkkkkkkmm',
    'MMMMMMMMMM',
  ],
  { k: 'ink', L: 'concreteLight', c: 'concrete', d: 'steel', D: 'concreteDark', m: 'earth', M: 'earthDark' },
);

export const SCENERY = {
  trees: [broadleaf(11), broadleaf(23), conifer(31), broadleaf(47), conifer(53)],
  crags: [crag(60), crag(71), crag(83), crag(94)],
  mound: MOUND,
  stake: STAKE,
  alarmStake: ALARM_STAKE,
  lot: LOT,
  hospital: HOSPITAL,
  mine: MINE,
  'power-station': POWER_STATION,
  lighthouse: LIGHTHOUSE,
  base: BASE,
  cache: CACHE,
  food: FOOD,
  tombstone: TOMBSTONE,
} as const;
