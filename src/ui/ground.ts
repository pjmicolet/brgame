import { CONFIG, terrainAt, type IslandMap, type Terrain } from '../sim/index.ts';
import { hash, noise } from './noise.ts';
import { INK } from './palette.ts';
import { TILE } from './screen.ts';

/** The whole island painted flat, seen from straight above, in palette indexes. */
export interface Ground {
  /** Full size first, then each half the size of the last. Small ones keep the distance calm. */
  levels: readonly GroundLevel[];
  /** Index into `TERRAINS` of every pixel of the full size level. */
  terrain: Uint8Array;
}

export interface GroundLevel {
  width: number;
  height: number;
  pixels: Uint8Array;
}

/** How many ground pixels a terrain edge may wander from the tile edge. */
const RAGGEDNESS = 5;
const SHALLOWS = 9;
const FAR = 255;
const LEVELS = 5;

export function paintGround(map: IslandMap): Ground {
  const width = map.width * TILE;
  const height = map.height * TILE;
  const terrain = raggedTerrain(map, width, height);
  const toLand = distanceTo(terrain, width, height, (t) => t !== 'sea');
  const toSea = distanceTo(terrain, width, height, (t) => t === 'sea');

  const pixels = new Uint8Array(width * height);
  const quadrant = CONFIG.map.quadrantTiles * TILE;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      const kind = TERRAINS[terrain[i] as number] as Terrain;
      if (kind === 'sea') {
        pixels[i] = seaInk(x, y, toLand[i] as number);
      } else if (toSea[i] === 1) {
        pixels[i] = INK.sandWet;
      } else {
        pixels[i] = boundaryInk(x, y, quadrant) ?? landInk(kind, x, y);
      }
    }
  }

  const levels: GroundLevel[] = [{ width, height, pixels }];
  while (levels.length < LEVELS) levels.push(halve(levels[levels.length - 1] as GroundLevel));
  return { levels, terrain };
}

export const TERRAINS: readonly Terrain[] = ['sea', 'beach', 'field', 'forest', 'hill', 'mountain'];

/** Terrain of every ground pixel, with the straight tile edges broken up. Tile middles stay true. */
function raggedTerrain(map: IslandMap, width: number, height: number): Uint8Array {
  const at = (x: number, y: number) => TERRAINS.indexOf(terrainAt(map, { x, y }));
  const result = new Uint8Array(width * height);
  for (let ty = 0; ty < map.height; ty++) {
    for (let tx = 0; tx < map.width; tx++) {
      const own = at(tx, ty);
      const around: number[] = [];
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) around.push(at(tx + dx, ty + dy));
      }
      const uniform = around.every((other) => other === own);
      for (let y = ty * TILE; y < (ty + 1) * TILE; y++) {
        for (let x = tx * TILE; x < (tx + 1) * TILE; x++) {
          let kind = own;
          if (!uniform) {
            const dx = (noise(x / 6, y / 6, 1) - 0.5) * 2 * RAGGEDNESS;
            const dy = (noise(x / 6, y / 6, 2) - 0.5) * 2 * RAGGEDNESS;
            const column = Math.floor((x + dx) / TILE) - tx + 1;
            const row = Math.floor((y + dy) / TILE) - ty + 1;
            kind = around[row * 3 + column] ?? own;
          }
          result[y * width + x] = kind;
        }
      }
    }
  }
  return result;
}

/** Steps from each pixel to the nearest one that matches, up to `FAR`. */
function distanceTo(
  terrain: Uint8Array,
  width: number,
  height: number,
  matches: (terrain: Terrain) => boolean,
): Uint8Array {
  const isMatch = TERRAINS.map(matches);
  const distance = new Uint8Array(width * height).fill(FAR);
  const relax = (i: number, other: number) => {
    const next = (distance[other] as number) + 1;
    if (next < (distance[i] as number)) distance[i] = next;
  };
  for (let i = 0; i < distance.length; i++) {
    if (isMatch[terrain[i] as number]) distance[i] = 0;
    if (i % width > 0) relax(i, i - 1);
    if (i >= width) relax(i, i - width);
  }
  for (let i = distance.length - 1; i >= 0; i--) {
    if (i % width < width - 1) relax(i, i + 1);
    if (i < distance.length - width) relax(i, i + width);
  }
  return distance;
}

const WAVES = [INK.wave0, INK.wave1, INK.wave2] as const;
const OPEN_WAVES: ReadonlySet<number> = new Set(WAVES);

/** Sea at a point that is `toLand` pixels from the shore. */
export function seaInk(x: number, y: number, toLand: number): number {
  if (toLand <= 2) return hash(x >> 1, y >> 1, 3) % 4 === 0 ? INK.foam1 : INK.foam0;
  if (toLand <= 4 && hash(x >> 2, y >> 1, 4) % 3 === 0) return INK.foam1;

  // One short crest per cell, at a random place and time.
  const cellX = x >> 4;
  const cellY = y >> 3;
  const random = hash(cellX, cellY, 5);
  const across = (x & 15) - (random & 7);
  const down = (y & 7) - ((random >>> 4) & 3);
  const crest = down === 1 ? across === 0 || across === 6 : down === 0 && across > 0 && across < 6;
  if (crest) return WAVES[(random >>> 8) % WAVES.length] as number;

  return toLand + noise(x / 9, y / 9, 6) * 6 < SHALLOWS + 3 ? INK.shallows : INK.sea;
}

/** Size of the repeating patch of open sea shown beyond the edge of the map. */
const PATCH = 128;
const OPEN_SEA = Uint8Array.from({ length: PATCH * PATCH }, (_, i) =>
  seaInk(i % PATCH, Math.floor(i / PATCH), FAR),
);

export const openSeaInk = (x: number, y: number): number =>
  OPEN_SEA[(y & (PATCH - 1)) * PATCH + (x & (PATCH - 1))] as number;

/** Ground colours for each kind of land: main, dark and light. */
const LAND: Record<Exclude<Terrain, 'sea'>, readonly [number, number, number]> = {
  beach: [INK.sand, INK.sandDark, INK.sandLight],
  field: [INK.grass, INK.grassDark, INK.grassLight],
  forest: [INK.leafFloor, INK.leafFloorDark, INK.tuft],
  hill: [INK.hill, INK.hillDark, INK.hillLight],
  mountain: [INK.scree, INK.screeDark, INK.rockDark],
};

/**
 * The ground at one point seen from close up. `detail` is how many strokes to fit into each ground
 * pixel, both across and down, so that it does not turn into large squares.
 */
export function closeInk({ levels, terrain }: Ground, x: number, y: number, detail: number): number {
  const { width, height, pixels } = levels[0] as GroundLevel;
  const column = Math.floor(x);
  const row = Math.floor(y);
  const fineX = Math.floor(x * detail);
  const fineY = Math.floor(y * detail);
  if (column < 0 || row < 0 || column >= width || row >= height) return openSeaInk(fineX, fineY);
  const i = row * width + column;
  const ink = pixels[i] as number;
  const kind = TERRAINS[terrain[i] as number] as Terrain;
  if (kind === 'sea') return ink === INK.sea || OPEN_WAVES.has(ink) ? openSeaInk(fineX, fineY) : ink;
  const isPlain = ink === INK.tuft || LAND[kind].includes(ink);
  return isPlain ? landInk(kind, fineX, fineY) : ink;
}

function landInk(terrain: Exclude<Terrain, 'sea'>, x: number, y: number): number {
  const [main, dark, light] = LAND[terrain];
  if (terrain === 'field' && isTuft(x, y)) return INK.tuft;
  // Short slanted strokes, thicker in some places than others.
  const stroke = hash((x + y) >> 1, y >> 1, 7) % 100;
  const patch = noise(x / 40, y / 40, 8);
  const busy = terrain === 'beach' ? 8 : 16;
  if (stroke < busy + patch * 14) return dark;
  if (stroke > 100 - busy - (1 - patch) * 10) return light;
  return main;
}

/** Small V-shaped blades of grass, scattered thinly. */
function isTuft(x: number, y: number): boolean {
  const random = hash(x >> 4, y >> 4, 9);
  if (random % 3 !== 0) return false;
  const across = (x & 15) - ((random >>> 4) % 12);
  const down = (y & 15) - ((random >>> 8) % 13);
  return (down === 0 && (across === 0 || across === 3)) || (down === 1 && (across === 1 || across === 2));
}

/** A dashed line where one quadrant meets the next. */
function boundaryInk(x: number, y: number, quadrant: number): number | null {
  const fromVertical = offsetFromEdge(x, quadrant);
  const fromHorizontal = offsetFromEdge(y, quadrant);
  const onVertical = Math.abs(fromVertical) <= 1 && y % 12 < 7;
  const onHorizontal = Math.abs(fromHorizontal) <= 1 && x % 12 < 7;
  if (onVertical || onHorizontal) return INK.line;
  const besideVertical = fromVertical === 2 && y % 12 < 7;
  const belowHorizontal = fromHorizontal === 2 && x % 12 < 7;
  return besideVertical || belowHorizontal ? INK.lineDark : null;
}

/** Signed distance to the nearest multiple of `size`. */
function offsetFromEdge(value: number, size: number): number {
  const inside = value % size;
  return inside > size / 2 ? inside - size : inside;
}

/** Half size, keeping the commonest colour of each group of four pixels. */
function halve({ width, height, pixels }: GroundLevel): GroundLevel {
  const half = { width: width >> 1, height: height >> 1 };
  const result = new Uint8Array(half.width * half.height);
  for (let y = 0; y < half.height; y++) {
    for (let x = 0; x < half.width; x++) {
      const i = y * 2 * width + x * 2;
      const a = pixels[i] as number;
      const b = pixels[i + 1] as number;
      const c = pixels[i + width] as number;
      const d = pixels[i + width + 1] as number;
      result[y * half.width + x] = a === b || a === c || a === d ? a : b === c || b === d ? b : c === d ? c : a;
    }
  }
  return { ...half, pixels: result };
}
