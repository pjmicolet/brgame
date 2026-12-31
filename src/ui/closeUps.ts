import { hash, noise } from './noise.ts';
import { fromShape, SCENERY, type Sprite } from './sprites.ts';
import type { ColourName } from './palette.ts';
import type { LargeLook } from '../sim/index.ts';

/** How something looks to a person standing near it, rather than from high above the island. */
export interface CloseUp {
  /** Finely drawn, for when it is near. The small map sprite is clearer from far away. */
  sprite: Sprite;
  /** Real size in ground pixels. The map shrinks tall things, which would look like toys here. */
  width: number;
  height: number;
}

interface Clump {
  x: number;
  y: number;
  radius: number;
}

/** Leaves in round clumps, each lit from the upper left. Later clumps are in front. */
function leavesAt(
  clumps: readonly Clump[],
  x: number,
  y: number,
  seed: number,
): ColourName | null {
  for (let i = clumps.length - 1; i >= 0; i--) {
    const clump = clumps[i] as Clump;
    const dx = (x - clump.x) / clump.radius;
    const dy = (y - clump.y) / (clump.radius * 0.85);
    const edge = dx * dx + dy * dy + (noise(x / 3, y / 3, seed + i) - 0.5) * 0.7;
    if (edge > 1) continue;
    const speckle = (noise(x / 1.8, y / 1.8, seed + 50) - 0.5) * 1.1;
    const light = -dx * 0.5 - dy * 0.8 + speckle;
    if (light > 0.62) return 'leafLight';
    if (light > 0) return 'leaf';
    return light > -0.55 ? 'leafDark' : 'leafDeep';
  }
  return null;
}

/** A thick trunk that forks into a wide crown. */
function broadleaf(seed: number): Sprite {
  const clumps = Array.from({ length: 13 }, (_, i): Clump => {
    // From the back and top of the crown to the front and bottom.
    const angle = (hash(i, 0, seed) % 628) / 100;
    const reach = i < 4 ? 14 : 19;
    return {
      x: 32 + Math.cos(angle) * reach,
      y: 20 + i * 1.7 + Math.sin(angle) * 9,
      radius: 11 + (hash(i, 1, seed) % 5),
    };
  });
  return fromShape(64, 88, (x, y) => {
    const leaves = leavesAt(clumps, x, y, seed);
    if (leaves) return leaves;
    if (y < 30) return null;
    const flare = y > 80 ? (y - 80) * 0.6 : 0;
    const across = x - 32 - Math.sin(y / 13 + seed) * 1.5;
    const half = 3.6 + flare;
    if (Math.abs(across) > half) return null;
    if (across > half - 2) return 'hole';
    return hash(x, y >> 2, seed) % 4 === 0 ? 'hole' : 'trunk';
  });
}

/** Ragged tiers of branches, each in the shadow of the one above. */
function conifer(seed: number): Sprite {
  const height = 100;
  const trunkFrom = 90;
  const tiers = 7;
  return fromShape(52, height, (x, y) => {
    const dx = x - 26;
    if (y >= trunkFrom) return Math.abs(dx) <= 2 ? (dx > 0 ? 'hole' : 'trunk') : null;
    const down = (y / trunkFrom) * tiers;
    const tier = Math.floor(down);
    const within = down - tier;
    const ragged = (noise(x / 2, tier * 5, seed) - 0.5) * 5;
    const half = 2 + tier * 1.9 + within * (7 + tier * 0.9) + (hash(y, tier, seed) % 3) - 1;
    if (Math.abs(dx + ragged * 0.3) > Math.min(25, half)) return null;
    if (within < 0.2 && tier > 0) return 'leafDeep';
    const light = -dx / 26 + (noise(x / 1.6, y / 3, seed + 1) - 0.5) * 1.2 - within * 0.2;
    return light > 0.3 ? 'pineLight' : light > -0.15 ? 'pine' : light > -0.6 ? 'pineDark' : 'leafDeep';
  });
}

/** A tall broken rock face, lit from the west. */
function crag(seed: number): Sprite {
  const width = 128;
  const height = 100;
  const peak = 48 + (seed % 32);
  return fromShape(width, height, (x, y) => {
    const spread = 2 + y * 0.52;
    const left = peak - spread - (noise(y / 14, 0, seed) - 0.3) * 24 + noise(y / 3, 1, seed) * 3;
    const right = peak + spread + (noise(y / 14, 9, seed) - 0.3) * 24 - noise(y / 3, 2, seed) * 3;
    if (x < left || x > right) return null;
    const ridge = peak + (noise(y / 17, 5, seed) - 0.5) * 30 + (noise(y / 4, 6, seed) - 0.5) * 6;
    // Slabs leaning one way on the lit side and the other way in shadow.
    const lean = x < ridge ? x + y * 0.5 : x - y * 0.6;
    const slab = noise(lean / 9, y / 26, seed + 3);
    const grain = noise(lean / 2.4, y / 7, seed + 4);
    if (grain > 0.8) return x < ridge ? 'rockDark' : 'rockDeep';
    if (x < ridge) return slab > 0.6 ? 'rockLight' : slab > 0.3 ? 'rockMid' : 'rockDark';
    return slab > 0.66 ? 'rockMid' : slab > 0.34 ? 'rockDark' : 'rockDeep';
  });
}

const MOUND = fromShape(96, 30, (x, y) => {
  const dx = (x - 47.5) / 48;
  const top = 28 * (1 - Math.sqrt(Math.max(0, 1 - dx * dx))) + noise(x / 3, 0, 5) * 3;
  if (y < top) return null;
  const light = (noise(x / 5, y / 2, 6) - 0.5) * 0.9 - dx * 0.5 + 0.6 - (y - top) / 22;
  return light > 0.6 ? 'moundLight' : light > 0.1 ? 'moundMid' : 'moundDark';
});

const STAKE = fromShape(12, 36, (x, y) => {
  if (x === 0 || x === 11 || y === 0) return 'ink';
  if (y < 12) return x > 8 ? 'roofDark' : 'stakeRed';
  return x > 8 ? 'rockMid' : hash(x >> 1, y >> 2, 3) % 6 === 0 ? 'rockMid' : 'line';
});

/** Red and white bands under two lamps that flash in turn. */
const ALARM_STAKE = fromShape(20, 60, (x, y) => {
  if (y < 14) {
    if (y === 0 || y === 13 || x === 0 || x === 19 || x === 9 || x === 10) return 'ink';
    return x < 10 ? 'lamp0' : 'lamp1';
  }
  if (x < 4 || x > 15) return null;
  if (x === 4 || x === 15) return 'ink';
  return Math.floor((y - 14) / 8) % 2 === 0 ? 'zoneLine' : 'line';
});

/** A wooden house left to rot: boards missing, roof fallen in, the door hanging open. */
const LOT = fromShape(100, 88, (x, y) => {
  const weeds = 84 - (hash(x >> 1, 0, 8) % 9);
  if (y >= weeds && hash(x, 1, 8) % 3 > 0) return y % 3 === 0 ? 'leafLight' : 'leafDark';

  if (x >= 74 && x <= 82 && y < 16) {
    return y < 2 || x === 74 || x === 82 ? 'ink' : (x + (y >> 2) * 3) % 6 === 0 || y % 4 === 0 ? 'wallDark' : 'roofDark';
  }
  const eaves = 40;
  if (y < eaves) {
    const slope = 13 - ((y - 8) * 13) / (eaves - 8);
    const sag = Math.sin((x / 100) * Math.PI) * 2;
    if (y < 8 + sag || x < slope || x > 99 - slope) return null;
    const dx = (x - 47) / 17;
    const dy = (y - 23) / 11;
    const hole = dx * dx + dy * dy + (noise(x / 4, y / 4, 9) - 0.5) * 0.9;
    if (hole < 1) return x % 11 < 2 ? 'trunk' : 'hole';
    if (hole < 1.2 || y < 10 + sag || y >= eaves - 2) return 'ink';
    const row = Math.floor(y / 5);
    if (y % 5 === 0) return 'roofDark';
    if ((x + row * 5) % 10 === 0) return 'roofDark';
    const worn = hash(Math.floor((x + row * 5) / 10), row, 10) % 9;
    return worn === 0 ? 'roofDark' : worn < 3 ? 'roofLight' : 'roof';
  }

  if (x < 7 || x > 92) return null;
  if (x === 7 || x === 92 || y === 87) return 'ink';
  if (y < eaves + 4) return 'wallDark';
  if (x >= 18 && x <= 42 && y >= 50 && y <= 69) {
    if (x < 20 || x > 40 || y < 52 || y > 67) return 'trunk';
    // Two boards nailed across.
    const first = y - 55 - (x - 20) * 0.2;
    const second = y - 64 + (x - 20) * 0.12;
    if ((first >= 0 && first < 4) || (second >= 0 && second < 3)) return 'sandDark';
    return x === 30 ? 'trunk' : 'hole';
  }
  if (x >= 60 && x <= 80 && y >= 48) {
    if (x < 62 || x > 78 || y < 50) return 'trunk';
    // The door, swung half open.
    if (x > 70 && y > 50 + (x - 70) * 0.5) return x === 71 ? 'ink' : x % 4 === 0 ? 'wallDark' : 'trunk';
    return 'hole';
  }
  const board = Math.floor(y / 6);
  if (y % 6 === 0 || (x + board * 17) % 34 === 0) return 'wallDark';
  if (noise(x / 9, board * 3, 11) > 0.82) return 'hole';
  return noise(x / 7, y / 2, 12) + x / 300 > 0.62 ? 'wall' : 'wallLight';
});

/** The hospital: long left empty, but its red cross still shows from far off. */
const HOSPITAL = fromShape(180, 140, (x, y) => {
  const weeds = 136 - (hash(x >> 1, 0, 21) % 8);
  if (y >= weeds && hash(x, 1, 21) % 3 > 0) return y % 3 === 0 ? 'leafLight' : 'leafDark';

  const inMiddle = x >= 58 && x <= 121;
  if (inMiddle && y < 54) {
    if (y < 2 || x < 60 || x > 119) return 'ink';
    const across = Math.abs(x - 89.5);
    const down = Math.abs(y - 27);
    const inCross = (across < 7 && down <= 20) || (across < 20 && down <= 6);
    return inCross ? 'stakeRed' : noise(x / 6, y / 14, 22) > 0.78 ? 'sheetDark' : 'sheet';
  }
  if (y < 44) return null;
  if (x < 2 || x > 177 || y > 137) return 'ink';
  if (y < 54) return y < 46 ? 'ink' : y > 51 ? 'concreteDark' : 'concrete';
  // The way in: a red board over two glass doors.
  if (inMiddle && y >= 96) {
    if (y < 106) return y === 96 || y === 105 || x === 58 || x === 121 ? 'ink' : 'stakeRed';
    if (x < 64 || x > 115) return 'wallDark';
    if (y < 109 || Math.abs(x - 89.5) < 2 || x < 67 || x > 112) return 'ink';
    return (x + y) % 23 < 3 ? 'glass' : 'hole';
  }
  const column = x % 26;
  const isWindowRow = (y >= 62 && y <= 82) || (y >= 106 && y <= 126);
  if (isWindowRow && column >= 8 && column <= 22 && x < 174) {
    const edge = column === 8 || column === 22 || y === 62 || y === 82 || y === 106 || y === 126;
    if (edge || column === 15) return 'concreteDark';
    // Some panes are broken, others still catch the sky.
    return hash(x >> 3, y >> 4, 23) % 3 === 0 ? 'glass' : 'hole';
  }
  if (y === 94 || y === 95) return 'concrete';
  if (noise(x / 3, y / 24, 24) > 0.78) return 'wall';
  return x > 156 ? 'wall' : 'wallLight';
});

/** The mine: the black mouth of the shaft in a heap of spoil, under its timber winding tower. */
const MINE = fromShape(170, 144, (x, y) => {
  const wheel = Math.hypot(x - 122, y - 22);
  if (wheel < 21) {
    if (wheel > 17 || wheel < 4) return 'ink';
    if (Math.abs(x - 122) < 1.5 || Math.abs(y - 22) < 1.5 || Math.abs(Math.abs(x - 122) - Math.abs(y - 22)) < 1.5) return 'steel';
    return null;
  }
  const lean = (y - 22) * 0.26;
  if (y >= 22 && y < 126) {
    for (const leg of [114 - lean, 130 + lean]) {
      if (Math.abs(x - leg) >= 4) continue;
      if (x < leg - 2) return 'wood';
      return x > leg + 2 ? 'ink' : 'trunk';
    }
    if (x > 114 - lean && x < 130 + lean) {
      if (y % 30 < 4) return 'woodDark';
      const across = (x - 122) / (8 + lean);
      if (Math.abs(Math.abs(across) - Math.abs(((y % 30) - 17) / 13)) < 0.12) return 'woodDeep';
    }
  }
  if (x >= 30 && x <= 90 && y >= 76) {
    // The beam over the two posts.
    if (y < 78 || (y > 86 && y < 88)) return 'ink';
    if (y < 80) return 'woodLight';
    if (y < 88) return 'wood';
    if (x === 30 || x === 90 || x === 41 || x === 79) return 'ink';
    if (x < 42 || x > 78) return (x + (y >> 3)) % 7 === 0 ? 'woodDark' : 'wood';
    // Rails lead into the dark.
    return y > 126 && (Math.abs(x - 49) < 2 || Math.abs(x - 71) < 2) ? 'steel' : 'hole';
  }
  const top = 56 + Math.abs(x - 62) * 0.5 + noise(x / 14, 1, 73) * 16;
  if (y < top) return null;
  if (y < top + 2 || y > 141) return 'ink';
  const stone = noise(x / 8, y / 6, 74);
  if (stone > 0.66) return 'rockDark';
  if (stone < 0.3) return 'rockLight';
  return x < 60 || noise(x / 3, y / 3, 75) > 0.5 ? 'rockMid' : 'rockDark';
});

/** The power station: a long brick hall with two chimneys that show from far off. */
const POWER_STATION = fromShape(196, 164, (x, y) => {
  for (const left of [32, 86]) {
    if (x >= left && x < left + 28 && y < 84) {
      if (x < left + 2 || x > left + 25 || y < 2) return 'ink';
      if ((y >= 12 && y < 24) || (y >= 40 && y < 52)) return x > left + 19 ? 'sheetDark' : 'sheet';
      return x > left + 19 || y % 14 === 0 ? 'concreteDark' : 'concrete';
    }
  }
  if (y < 80) return null;
  if (x < 2 || x > 193 || y < 82 || y > 161) return 'ink';
  if (y < 94) return y > 91 ? 'ink' : 'steel';
  if (x >= 136 && x <= 180 && y >= 120) {
    if (x < 139 || x > 177 || y < 123 || Math.abs(x - 158) < 2) return 'ink';
    return y % 6 === 0 ? 'metalDark' : 'steel';
  }
  if (x < 126 && x % 30 >= 10 && x % 30 <= 22 && y >= 104 && y <= 148) {
    if (x % 30 === 10 || x % 30 === 22 || y === 104 || y === 148) return 'ink';
    if (x % 30 === 16 || y % 11 === 0) return 'metalDark';
    return hash(x >> 3, y >> 4, 76) % 3 === 0 ? 'hole' : 'brass';
  }
  const course = Math.floor(y / 6);
  if (y % 6 === 0 || (x + course * 7) % 16 === 0) return 'mortar';
  return x > 178 || hash((x + course * 7) >> 4, course, 77) % 4 === 0 ? 'brickDark' : 'brick';
});

/** The lighthouse: a striped tower, taller than anything around it. */
const LIGHTHOUSE = fromShape(80, 190, (x, y) => {
  const dx = x - 39.5;
  if (y < 18) {
    if (Math.abs(dx) >= y + 3) return null;
    return Math.abs(dx) > y || y < 2 ? 'ink' : 'roof';
  }
  if (y < 42) {
    if (Math.abs(dx) > 20) return null;
    if (Math.abs(dx) > 18 || y < 21 || Math.abs(dx) % 9 < 1.5) return 'ink';
    return Math.hypot(dx, y - 31) < 7 ? 'sheet' : 'brass';
  }
  // The gallery around the lamp.
  if (y < 52) {
    if (Math.abs(dx) > 30) return null;
    if (y < 48) return y < 44 || Math.abs(dx) % 7 < 1.5 ? 'ink' : null;
    return 'ink';
  }
  const half = 18 + ((y - 52) * 17) / 138;
  if (Math.abs(dx) > half) return null;
  if (Math.abs(dx) > half - 2 || y > 187) return 'ink';
  if (y >= 160 && Math.abs(dx) < 10) return y < 163 || Math.abs(dx) > 7 ? 'woodDark' : 'hole';
  if (Math.abs(dx + 4) < 4 && ((y >= 90 && y < 100) || (y >= 126 && y < 136))) return 'hole';
  const isRed = Math.floor((y - 52) / 28) % 2 === 0;
  if (dx > half * 0.45) return isRed ? 'roofDark' : 'sheetDark';
  if (isRed) return 'stakeRed';
  return noise(x / 4, y / 20, 78) > 0.75 ? 'sheetDark' : 'sheet';
});

/** The organisers' base, behind wire. It must be recognisable at any distance. */
const BASE = fromShape(232, 152, (x, y) => {
  const wing = x < 56 ? x : x >= 176 ? 231 - x : null;
  if (wing !== null) {
    if (y < 72) return null;
    if (wing % 28 < 3) return wing % 28 === 2 ? 'ink' : 'steel';
    if (y < 80) return (x + y) % 6 === 0 || y === 76 ? 'wire' : null;
    if (y < 82 || y > 149) return 'steel';
    return (x + y) % 8 === 0 || (x - y + 160) % 8 === 0 ? 'wire' : null;
  }
  const across = x - 56;
  if (y < 40) {
    if (across === 20 || across === 21) return 'ink';
    const wave = Math.round(Math.sin(across / 6) * 2);
    if (across > 21 && across < 56 && y > 3 + wave && y < 24 + wave) {
      return Math.abs(y - 13 - wave) < 3 ? 'line' : 'zoneLine';
    }
    return null;
  }
  if (across < 2 || across > 117 || y < 42 || y > 149) return 'ink';
  if (y < 56) return y > 52 ? 'concreteDark' : 'concreteLight';
  if (y >= 66 && y <= 86 && across >= 12 && across <= 107 && across % 32 >= 12) {
    if (y < 68 || y > 84 || across % 32 < 14 || across % 32 > 29) return 'ink';
    return across % 4 === 0 ? 'steel' : 'hole';
  }
  if (y >= 100 && across >= 36 && across <= 83) {
    if (y < 102 || across < 38 || across > 81) return 'ink';
    if (y < 112) return (across + y) % 16 < 8 ? 'line' : 'zoneLine';
    if (across === 59 || across === 60) return 'ink';
    return y % 9 === 0 ? 'ink' : 'steel';
  }
  // Rain streaks and joins between slabs.
  if (y % 47 === 0 || across % 40 === 0) return 'concreteDark';
  if (noise(across / 2, y / 22, 13) > 0.8) return 'concreteDark';
  return across > 100 ? 'concreteDark' : across < 16 ? 'concreteLight' : 'concrete';
});

const twigs = (width: number, from: number, seed: number): Clump[] =>
  Array.from({ length: 9 }, (_, i) => ({
    x: ((i + 0.5) * width) / 9,
    y: from + (hash(i, 0, seed) % 10),
    radius: 5 + (hash(i, 1, seed) % 4),
  }));

/** Two crates pushed under branches. */
const CACHE_LEAVES = [...twigs(72, 36, 14), { x: 12, y: 14, radius: 9 }, { x: 62, y: 20, radius: 9 }];
const CACHE = fromShape(72, 46, (x, y) => {
  const leaves = leavesAt(CACHE_LEAVES, x, y, 15);
  if (leaves) return leaves;
  const upper = x >= 20 && x <= 48 && y >= 3 && y < 20;
  const lower = x >= 10 && x <= 64 && y >= 20;
  if (!upper && !lower) return null;
  const left = upper ? 20 : x < 38 ? 10 : 38;
  const right = upper ? 48 : x < 38 ? 37 : 64;
  const top = upper ? 3 : 20;
  if (x === left || x === right || y === top) return 'ink';
  if (x < left + 4 || x > right - 4 || y < top + 4) return 'sandDark';
  return (y - top) % 6 === 0 ? 'ink' : hash(x >> 2, (y - top) / 6, 16) % 4 === 0 ? 'sandWet' : 'trunk';
});

const BUSH = [
  ...twigs(68, 26, 17),
  ...[14, 26, 38, 50].map((x, i) => ({ x, y: 14 + (i % 2) * 5, radius: 12 })),
  { x: 22, y: 28, radius: 11 },
  { x: 46, y: 29, radius: 11 },
];
const FOOD = fromShape(68, 44, (x, y) => {
  const leaves = leavesAt(BUSH, x, y, 18);
  const column = x >> 3;
  const row = y >> 3;
  const random = hash(column, row, 19);
  const dx = (x & 7) - 2 - (random % 3);
  const dy = (y & 7) - 2 - ((random >>> 4) % 3);
  if (leaves && random % 5 < 2 && dx * dx + dy * dy < 5) return dx < 0 && dy < 0 ? 'line' : 'fruit';
  return leaves;
});

/** The sight close by of each look of a large place. */
const LARGE_CLOSE_UPS: Readonly<Record<LargeLook, CloseUp>> = {
  hospital: { sprite: HOSPITAL, width: 68, height: 50 },
  mine: { sprite: MINE, width: 64, height: 54 },
  'power-station': { sprite: POWER_STATION, width: 72, height: 60 },
  lighthouse: { sprite: LIGHTHOUSE, width: 32, height: 78 },
};

const CLOSE_UPS: ReadonlyMap<Sprite, CloseUp> = new Map([
  [SCENERY.trees[0], { sprite: broadleaf(11), width: 34, height: 46 }],
  [SCENERY.trees[1], { sprite: broadleaf(23), width: 36, height: 48 }],
  [SCENERY.trees[2], { sprite: conifer(31), width: 30, height: 58 }],
  [SCENERY.trees[3], { sprite: broadleaf(47), width: 34, height: 44 }],
  [SCENERY.trees[4], { sprite: conifer(53), width: 28, height: 54 }],
  ...SCENERY.crags.map(
    (small, i): [Sprite, CloseUp] => [small, { sprite: crag(60 + i * 11), width: 74, height: 58 }],
  ),
  [SCENERY.mound, { sprite: MOUND, width: 34, height: 10 }],
  [SCENERY.stake, { sprite: STAKE, width: 3, height: 10 }],
  [SCENERY.alarmStake, { sprite: ALARM_STAKE, width: 5, height: 16 }],
  [SCENERY.lot, { sprite: LOT, width: 44, height: 39 }],
  ...Object.entries(LARGE_CLOSE_UPS).map(([look, closeUp]): [Sprite, CloseUp] => [SCENERY[look as LargeLook], closeUp]),
  [SCENERY.base, { sprite: BASE, width: 122, height: 80 }],
  [SCENERY.cache, { sprite: CACHE, width: 18, height: 11 }],
  [SCENERY.food, { sprite: FOOD, width: 20, height: 13 }],
]);

export const closeUpOf = (small: Sprite): CloseUp =>
  CLOSE_UPS.get(small) ?? { sprite: small, width: small.width, height: small.height };
