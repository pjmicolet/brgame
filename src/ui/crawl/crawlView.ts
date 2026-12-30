import { PALETTE_SIZE, SHADE_LEVELS } from '../palette.ts';
import { SCREEN, WINDOW } from '../screen.ts';
import type { Sprite } from '../sprites.ts';
import { sizeFor, type Picture } from './picture.ts';

/**
 * The inside of a building on a grid in first person: thin walls between tiles, found with one ray
 * for each column of the picture. Knows nothing about hospitals, keys or the sim.
 */

/** Pixels of art along one tile of wall, floor or ceiling, and up a wall. */
export const WALL_ART = { width: 128, height: 107 } as const;
/** The same in tiles. */
export const WALL_HEIGHT = WALL_ART.height / WALL_ART.width;
/** The eye is behind the middle of the tile, or a wall in front would be all there is to see. */
const STEP_BACK = 0.42;
/** Such that a wall right ahead is seen at exactly the size it was painted. */
const FOCAL = WALL_ART.width * (0.5 + STEP_BACK);
const EYE_HEIGHT = 0.5;
const HORIZON = 56;
const NEAREST = 0.12;
const FARTHEST = 40;

const { width: WIDTH, height: HEIGHT } = WINDOW;

/** The side of a tile that something is on: north, east, south, west. */
export type Side = 0 | 1 | 2 | 3;

/** What stands on one side of a tile, as seen from that tile. Clear pixels show what is behind. */
export interface EdgeView {
  frame: Picture;
  /** The part that swings, painted in place between two columns of the wall. */
  leaf?: { picture: Picture; from: number; to: number; isDouble: boolean };
  /** Whether nothing shows through while it is shut. */
  isSolid: boolean;
  /** From 0 to 1. */
  openness: number;
}

export interface Tile {
  floor: Picture;
  ceiling: Picture;
  /** Steps of shade on top of what distance does. */
  gloom: number;
  /** By `Side`. Null is open. */
  edges: readonly (EdgeView | null)[];
}

/** Something upright that always faces the viewer. Sizes are in tiles. */
export interface Standing {
  picture: Picture;
  x: number;
  y: number;
  /** From the floor to its bottom edge. */
  above: number;
  width: number;
  height: number;
  /** Loses less to the dark, as with people: they have to be noticed. */
  standsOut?: boolean;
}

/** A plate sticking out from a wall, drawn at a few fixed sizes to stay readable. */
export interface Plate {
  /** Where it is fixed to the wall. */
  x: number;
  y: number;
  /** Which way it sticks out. */
  outX: number;
  outY: number;
  /** Middle of the plate, in tiles from the floor. */
  height: number;
  spriteAt: (depth: number) => Sprite | null;
}

export interface Surroundings {
  tileAt: (x: number, y: number) => Tile | null;
  /** Steps of shade for every tile of distance. */
  fallOff: number;
  standing: readonly Standing[];
  plates: readonly Plate[];
}

export interface Viewpoint {
  x: number;
  y: number;
  /** Quarter turns to the right from north. */
  quarters: number;
  /** From 0 to 1, which is black. */
  dark: number;
}

/** How wide a tile is on the screen, seen from the front. */
export const tileWidthAt = (depth: number): number => FOCAL / depth;

const depths = new Float32Array(WIDTH * HEIGHT);

const shadeAt = (level: number, column: number, row: number): number => {
  // Every other pixel is a little ahead, which softens the steps from one shade to the next.
  const shade = Math.floor(level + ((column + row) & 1) * 0.3);
  return Math.min(SHADE_LEVELS, Math.max(0, shade)) * PALETTE_SIZE;
};

/** Draws into packed pixels as wide as the screen, inside `WINDOW` only. `lookup` is from `createRoomPalette`. */
export function drawCrawl(target: Uint32Array, lookup: Uint32Array, place: Surroundings, view: Viewpoint): void {
  const angle = (view.quarters * Math.PI) / 2;
  const [ahead, right] = [{ x: Math.sin(angle), y: -Math.cos(angle) }, { x: Math.cos(angle), y: Math.sin(angle) }];
  const eye = { x: view.x - ahead.x * STEP_BACK, y: view.y - ahead.y * STEP_BACK };
  const { tileAt, fallOff } = place;
  const veil = view.dark * SHADE_LEVELS;
  const at = (column: number, row: number): number => (WINDOW.top + row) * SCREEN.width + WINDOW.left + column;
  depths.fill(Infinity);

  const drawEdge = (column: number, edge: EdgeView, along: number, depth: number, shade: number, shrink: number) => {
    const scale = FOCAL / depth;
    const top = HORIZON - (WALL_HEIGHT - EYE_HEIGHT) * scale;
    const tall = WALL_HEIGHT * scale;
    const frame = sizeFor(edge.frame, shrink);
    const leaf = edge.leaf && leafAt(edge.leaf, edge.openness, along);
    const leafArt = edge.leaf && sizeFor(edge.leaf.picture, shrink);
    const from = Math.max(0, Math.ceil(top - 0.5));
    const to = Math.min(HEIGHT, Math.ceil(top + tall - 0.5));
    for (let row = from; row < to; row++) {
      const spot = row * WIDTH + column;
      if ((depths[spot] as number) !== Infinity) continue;
      const up = (row + 0.5 - top) / tall;
      let ink = 0;
      if (leafArt && leaf !== null && leaf !== undefined) ink = pick(leafArt, leaf, up);
      if (ink === 0) ink = pick(frame, along, up);
      if (ink === 0) continue;
      depths[spot] = depth;
      target[at(column, row)] = lookup[shadeAt(shade, column, row) + ink] as number;
    }
  };

  for (let column = 0; column < WIDTH; column++) {
    const slant = (column + 0.5 - WIDTH / 2) / FOCAL;
    const ray = { x: ahead.x + right.x * slant, y: ahead.y + right.y * slant };
    let [x, y] = [Math.floor(eye.x), Math.floor(eye.y)];
    const [stepX, stepY] = [ray.x > 0 ? 1 : -1, ray.y > 0 ? 1 : -1];
    const [everyX, everyY] = [Math.abs(1 / ray.x), Math.abs(1 / ray.y)];
    let nextX = (ray.x > 0 ? x + 1 - eye.x : eye.x - x) * everyX;
    let nextY = (ray.y > 0 ? y + 1 - eye.y : eye.y - y) * everyY;
    for (;;) {
      const isSideways = nextX < nextY;
      const depth = isSideways ? nextX : nextY;
      const tile = tileAt(x, y);
      if (!tile || depth > FARTHEST) break;
      const side: Side = isSideways ? (stepX > 0 ? 1 : 3) : stepY > 0 ? 2 : 0;
      const edge = tile.edges[side];
      if (edge && depth > NEAREST) {
        const hit = isSideways ? eye.y + ray.y * depth : eye.x + ray.x * depth;
        const part = hit - Math.floor(hit);
        const along = side === 0 || side === 1 ? part : 1 - part;
        // Walls seen at a slant are squeezed sideways, so they need calmer art sooner.
        const isSlanted = Math.abs(isSideways ? ahead.x : ahead.y) < 0.5;
        const shrink = ((WALL_ART.width * depth) / FOCAL) * (isSlanted ? 1.5 : 1);
        const shade = (depth - 1) * fallOff + tile.gloom + (isSideways ? 0.9 : 0) + veil;
        drawEdge(column, edge, along, depth, shade, shrink);
        if (edge.isSolid && edge.openness === 0) break;
      }
      if (isSideways) {
        x += stepX;
        nextX += everyX;
      } else {
        y += stepY;
        nextY += everyY;
      }
    }
  }

  for (let row = 0; row < HEIGHT; row++) {
    const below = row + 0.5 - HORIZON;
    const isFloor = below > 0;
    const depth = ((isFloor ? EYE_HEIGHT : WALL_HEIGHT - EYE_HEIGHT) * FOCAL) / Math.abs(below);
    const shrink = ((WALL_ART.width * depth) / FOCAL) * 1.3;
    for (let column = 0; column < WIDTH; column++) {
      const spot = row * WIDTH + column;
      if ((depths[spot] as number) !== Infinity) continue;
      const slant = (column + 0.5 - WIDTH / 2) / FOCAL;
      const x = eye.x + (ahead.x + right.x * slant) * depth;
      const y = eye.y + (ahead.y + right.y * slant) * depth;
      const [tileX, tileY] = [Math.floor(x), Math.floor(y)];
      const tile = depth > FARTHEST ? null : tileAt(tileX, tileY);
      let ink = 0;
      let shade = SHADE_LEVELS;
      if (tile) {
        ink = pick(sizeFor(isFloor ? tile.floor : tile.ceiling, shrink), x - tileX, y - tileY);
        shade = (depth - 1) * fallOff + tile.gloom + (isFloor ? 0.3 : 0.6) + veil;
      }
      target[at(column, row)] = lookup[shadeAt(shade, column, row) + ink] as number;
    }
  }

  const sight = (x: number, y: number) => {
    const [dx, dy] = [x - eye.x, y - eye.y];
    return { depth: dx * ahead.x + dy * ahead.y, across: dx * right.x + dy * right.y };
  };

  /** `left` and `top` may be outside the picture. */
  const stamp = (sprite: Sprite, box: { left: number; top: number; width: number; height: number }, depth: number, shade: number) => {
    const { left, top, width, height } = box;
    for (let row = Math.max(0, top); row < Math.min(HEIGHT, top + height); row++) {
      const line = Math.floor(((row - top + 0.5) * sprite.height) / height) * sprite.width;
      for (let column = Math.max(0, left); column < Math.min(WIDTH, left + width); column++) {
        const spot = row * WIDTH + column;
        if ((depths[spot] as number) <= depth) continue;
        const ink = sprite.pixels[line + Math.floor(((column - left + 0.5) * sprite.width) / width)] as number;
        if (ink === 0) continue;
        depths[spot] = depth;
        target[at(column, row)] = lookup[shadeAt(shade, column, row) + ink] as number;
      }
    }
  };

  for (const { picture, x, y, above, width, height, standsOut = false } of place.standing) {
    const { depth, across } = sight(x, y);
    if (depth < 0.35 || Math.abs(across) > depth * 1.1 + width) continue;
    const scale = FOCAL / depth;
    const box = { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
    const left = Math.round(WIDTH / 2 + across * scale - box.width / 2);
    const top = Math.round(HORIZON + (EYE_HEIGHT - above) * scale) - box.height;
    const gloom = tileAt(Math.floor(x), Math.floor(y))?.gloom ?? 0;
    const sprite = sizeFor(picture, (picture.sizes[0]?.width ?? 1) / box.width);
    stamp(sprite, { ...box, left, top }, depth, ((depth - 1) * fallOff + gloom) * (standsOut ? 0.55 : 1) + veil);
  }

  for (const { x, y, outX, outY, height, spriteAt } of place.plates) {
    const { depth, across } = sight(x, y);
    const outwards = outX * right.x + outY * right.y;
    if (depth < 0.6 || Math.abs(outwards) < 0.8) continue;
    const sprite = spriteAt(depth);
    if (!sprite) continue;
    const scale = FOCAL / depth;
    const wall = Math.round(WIDTH / 2 + across * scale);
    const left = outwards > 0 ? wall + 1 : wall - 1 - sprite.width;
    const top = Math.round(HORIZON + (EYE_HEIGHT - height) * scale - sprite.height / 2);
    const gloom = tileAt(Math.floor(x + outX * 0.1), Math.floor(y + outY * 0.1))?.gloom ?? 0;
    // Lit a little better than the wall behind it, as it is there to be read.
    const shade = ((depth - 1) * fallOff + gloom) * 0.5 + veil;
    stamp(sprite, { left, top, width: sprite.width, height: sprite.height }, depth, shade);
  }
}

const pick = ({ width, height, pixels }: Sprite, across: number, down: number): number => {
  const x = Math.min(width - 1, Math.max(0, Math.floor(across * width)));
  const y = Math.min(height - 1, Math.max(0, Math.floor(down * height)));
  return pixels[y * width + x] as number;
};

/** The part of a door leaf that is seen at a place along the wall, or null beside it. Leaves narrow as they swing. */
function leafAt({ from, to, isDouble }: NonNullable<EdgeView['leaf']>, openness: number, along: number): number | null {
  const [start, end] = [from / WALL_ART.width, to / WALL_ART.width];
  if (along < start || along >= end) return null;
  const shown = Math.cos((openness * Math.PI) / 2);
  if (shown < 0.02) return null;
  const middle = isDouble ? (start + end) / 2 : end;
  if (along < middle) {
    const into = (along - start) / shown;
    return into < middle - start ? start + into : null;
  }
  const into = (end - along) / shown;
  return into < end - middle ? end - into : null;
}
