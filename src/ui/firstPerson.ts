import type { Direction, Position } from '../sim/index.ts';
import { closeUpOf } from './closeUps.ts';
import { isBesideClosed, isNearBoundary } from './closedZones.ts';
import { turned } from './directions.ts';
import { closeInk, openSeaInk } from './ground.ts';
import { hash, noise } from './noise.ts';
import { hazeLevel, INK, PALETTE_SIZE, type Palette } from './palette.ts';
import { depthOfRow, FORWARDS, scaleAtDepth, sightingOf, type Camera, type Lens } from './projection.ts';
import type { Prop } from './scenery.ts';
import { SCREEN, TILE, WINDOW, type Box } from './screen.ts';
import { SCENERY, type Sprite } from './sprites.ts';
import type { World } from './worldView.ts';

/** The island through the player's own eyes, drawn from the same ground and scenery as the map. */

const RIGHT = WINDOW.left + WINDOW.width;
const BOTTOM = WINDOW.top + WINDOW.height;

/** Sees a quarter of the horizon, so that four ways of facing show all of it exactly once. */
const LENS: Lens = {
  centreX: WINDOW.left + WINDOW.width / 2,
  horizonY: WINDOW.top + 62,
  height: 13,
  focal: WINDOW.width / 2,
};
/** The eye is a little behind the middle of the tile, or anything next to it would fill the view. */
const STEP_BACK = 10;
/** Scenery nearer than this is in the player's face, and left out. */
const NEAREST_DEPTH = 15;

function eyeAt(tile: Position, facing: Direction): Camera {
  const forwards = FORWARDS[facing];
  return {
    x: tile.x * TILE + TILE / 2 - forwards.x * STEP_BACK,
    y: tile.y * TILE + TILE / 2 - forwards.y * STEP_BACK,
  };
}

/** Draws into packed pixels as wide as the screen, inside `WINDOW` only. */
export function drawFirstPerson(
  target: Uint32Array,
  world: World,
  tile: Position,
  facing: Direction,
  palette: Palette,
): void {
  const eye = eyeAt(tile, facing);
  drawSky(target, facing, palette);
  drawGround(target, world, eye, facing, palette);

  const seen: { prop: Prop; depth: number; across: number }[] = [];
  const reach = palette.hazeTo;
  const { scenery, closed } = world;
  const firstRow = Math.max(0, Math.floor((eye.y - reach) / TILE));
  const lastRow = Math.min(scenery.length - 1, Math.floor((eye.y + reach) / TILE));
  for (let row = firstRow; row <= lastRow; row++) {
    for (const prop of scenery[row] ?? []) {
      const isHere = Math.floor(prop.x / TILE) === tile.x && Math.floor(prop.y / TILE) === tile.y;
      const { depth, across } = sightingOf(eye, facing, prop);
      if (isHere || depth < NEAREST_DEPTH || depth > reach) continue;
      // Half the view is as wide as it is deep, and the base sticks out furthest.
      if (Math.abs(across) > depth + closeUpOf(SCENERY.base).width / 2) continue;
      seen.push({ prop, depth, across });
    }
  }
  seen.sort((a, b) => b.depth - a.depth);
  for (const { prop, depth, across } of seen) {
    const isAlarmed = prop.sprite === SCENERY.stake && isBesideClosed(closed, prop.x, prop.y);
    drawStanding(target, isAlarmed ? SCENERY.alarmStake : prop.sprite, depth, across, palette);
  }
}

const SKY_BANDS = 10;
/** Clouds and stars go all the way round, so they carry on from one way of facing to the next. */
const ROUND = WINDOW.width * 4;
const WAY_ROUND: Readonly<Record<Direction, number>> = { north: 0, east: 1, south: 2, west: 3 };

function drawSky(target: Uint32Array, facing: Direction, palette: Palette): void {
  const height = LENS.horizonY - WINDOW.top;
  const from = WAY_ROUND[facing] * WINDOW.width;
  for (let y = 0; y <= height; y++) {
    const band = Math.floor((y / height) * SKY_BANDS) / SKY_BANDS;
    for (let x = 0; x < WINDOW.width; x++) {
      const colour = isCloud(from + x, y, height) ? palette.sky(Math.min(1, band + 0.35)) : palette.sky(band);
      target[(WINDOW.top + y) * SCREEN.width + WINDOW.left + x] = colour;
    }
  }
  if (palette.star === null) return;
  for (let i = 0; i < 240; i++) {
    const x = (hash(i, 0, 40) % ROUND) - from;
    const y = hash(i, 1, 40) % (height - 8);
    if (x < 0 || x >= WINDOW.width || isCloud(from + x, y, height)) continue;
    target[(WINDOW.top + y) * SCREEN.width + WINDOW.left + x] = palette.star;
  }
}

/** Flat banks of cloud, thinner towards the horizon. */
function isCloud(round: number, y: number, height: number): boolean {
  const thickness = 5 + (1 - y / height) * 5;
  // Fade out where the sky meets itself again, so there is no seam there.
  const seam = Math.min(1, Math.min(round, ROUND - round) / 40);
  const shape = noise(round / 34, y / thickness, 41) * 0.7 + noise(round / 9, y / 3, 42) * 0.3;
  return shape * seam > 0.62;
}

function drawGround(
  target: Uint32Array,
  { ground, closed }: World,
  eye: Camera,
  facing: Direction,
  palette: Palette,
): void {
  const forwards = FORWARDS[facing];
  const rightwards = FORWARDS[turned(facing, 1)];
  for (let y = LENS.horizonY + 1; y < BOTTOM; y++) {
    const depth = depthOfRow(LENS, y);
    const step = 1 / scaleAtDepth(LENS, depth);
    const haze = hazeLevel(palette, depth) * PALETTE_SIZE;
    const detail = step < 0.3 ? 4 : step < 0.6 ? 2 : 1;
    const shrink = Math.min(ground.levels.length - 1, Math.max(0, Math.round(Math.log2(step))));
    const { width, height, pixels } = ground.levels[shrink] as World['ground']['levels'][number];
    const lineReach = Math.max(1, step);
    let across = (WINDOW.left - LENS.centreX) * step;
    for (let x = WINDOW.left; x < RIGHT; x++, across += step) {
      const groundX = eye.x + forwards.x * depth + rightwards.x * across;
      const groundY = eye.y + forwards.y * depth + rightwards.y * across;
      const column = Math.floor(groundX);
      const row = Math.floor(groundY);
      let ink: number;
      if (shrink === 0) {
        ink = closeInk(ground, groundX, groundY, detail);
      } else {
        const small = (row >> shrink) * width + (column >> shrink);
        const isOnMap = column >= 0 && row >= 0 && column >> shrink < width && row >> shrink < height;
        ink = isOnMap ? (pixels[small] as number) : openSeaInk(column, row);
      }
      if (ink > INK.foam1 && (isNearBoundary(column, lineReach) || isNearBoundary(row, lineReach))) {
        if (isBesideClosed(closed, column, row, lineReach)) ink = INK.zoneLine;
      }
      target[y * SCREEN.width + x] = palette.lookup[haze + ink] as number;
    }
  }
}

/** How big something is and where it stands in front of the eye, in ground pixels. */
export interface Placement {
  depth: number;
  /** From the middle of the view to the middle of the thing. Right is positive. */
  across: number;
  /** From the ground to the bottom of the thing. */
  above: number;
  width: number;
  height: number;
}

/** Where on the screen something is seen. It may stick out of `WINDOW`. */
export function boxOf({ depth, across, above, width, height }: Placement): Box {
  const scale = scaleAtDepth(LENS, depth);
  const drawn = {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
  return {
    ...drawn,
    left: Math.round(LENS.centreX + across * scale - drawn.width / 2),
    top: Math.round(LENS.horizonY + (LENS.height - above) * scale) - drawn.height,
  };
}

function drawStanding(
  target: Uint32Array,
  small: Sprite,
  depth: number,
  across: number,
  palette: Palette,
): void {
  const { sprite, width, height } = closeUpOf(small);
  const box = boxOf({ depth, across, above: 0, width, height });
  drawInWindow(target, box.height > small.height * 1.2 ? sprite : small, box, palette, depth);
}

/** Stretch a sprite over a box, leaving out whatever is outside `WINDOW`. */
export function drawInWindow(
  target: Uint32Array,
  sprite: Sprite,
  { left, top, width, height }: Box,
  palette: Palette,
  depth: number,
): void {
  const haze = hazeLevel(palette, depth) * PALETTE_SIZE;
  const toX = Math.min(width, RIGHT - left);
  const toY = Math.min(height, BOTTOM - top);
  for (let y = Math.max(0, WINDOW.top - top); y < toY; y++) {
    const row = Math.floor(((y + 0.5) * sprite.height) / height) * sprite.width;
    for (let x = Math.max(0, WINDOW.left - left); x < toX; x++) {
      const ink = sprite.pixels[row + Math.floor(((x + 0.5) * sprite.width) / width)] as number;
      if (ink !== 0) target[(top + y) * SCREEN.width + left + x] = palette.lookup[haze + ink] as number;
    }
  }
}

/** Where to point at a place in the view, or which way to turn to see it. */
export type Pointer = { x: number; y: number; foot: number } | 'left' | 'right';

export function pointerTo(place: Position, sprite: Sprite, tile: Position, facing: Direction): Pointer {
  const centre = { x: place.x * TILE + TILE / 2, y: place.y * TILE + TILE / 2 };
  const { depth, across } = sightingOf(eyeAt(tile, facing), facing, centre);
  if (depth <= 0 || Math.abs(across) > depth) return across < 0 ? 'left' : 'right';
  const { width, height } = closeUpOf(sprite);
  const box = boxOf({ depth, across, above: 0, width, height });
  return { x: box.left + Math.round(box.width / 2), y: box.top, foot: box.top + box.height };
}
