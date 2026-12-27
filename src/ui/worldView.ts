import { CONFIG, type Direction, type Position } from '../sim/index.ts';
import { seaInk, type Ground } from './ground.ts';
import { hash } from './noise.ts';
import { hazeLevel, INK, PALETTE_SIZE, type Palette } from './palette.ts';
import { depthOfRow, lensThrough, scaleAtDepth, toScreen, type Camera, type Point } from './projection.ts';
import type { Scenery } from './scenery.ts';
import { SCREEN, TILE, TOP_BAR_HEIGHT, VIEW_HEIGHT } from './screen.ts';
import { PLAYER, SCENERY, type Sprite } from './sprites.ts';

/** How far the camera stays behind the player, in ground pixels. */
const FOLLOW_DISTANCE = 112;
const PLAYER_ROW = 147;

export const LENS = lensThrough({
  centreX: SCREEN.width / 2,
  horizonY: TOP_BAR_HEIGHT + 24,
  y: PLAYER_ROW,
  depth: FOLLOW_DISTANCE,
  scale: 1.35,
});

/** Nearest scenery worth drawing: anything closer is wholly below the screen. */
const NEAREST_DEPTH = 45;
/** Widest any scenery reaches either side of where it stands, in ground pixels. */
const SCENERY_REACH = SCENERY.base.width / 2;

/** Rows from the top of the player that scenery may never cover. */
const PLAYER_ALWAYS_VISIBLE_ROWS = 17;
/** Scenery is see-through in this area around the player's feet, so the nearest tiles show. */
const CLEARING = { left: -26, right: 26, top: -26, bottom: 24 };

/** The tile someone is standing still on. */
export interface Standing {
  tile: Position;
  /** Sides that cannot be walked through. */
  blocked: readonly Direction[];
}

export interface Walker extends Point {
  facing: Direction;
  /** Still in the base, so not drawn. */
  isInside: boolean;
  /** 0 standing, 1 left foot forward, 2 right foot forward. */
  frame: 0 | 1 | 2;
  /** Null while walking. */
  standing: Standing | null;
}

export interface World {
  ground: Ground;
  scenery: Scenery;
  /** Whether each quadrant is closed now, in rows from the north-west. */
  closed: readonly boolean[];
}

/** Draws the island as the player sees it into packed pixels, `SCREEN.width` by `VIEW_HEIGHT`. */
export function drawWorld(
  target: Uint32Array,
  world: World,
  player: Walker,
  palette: Palette,
): void {
  const { scenery, closed } = world;
  const camera = { x: player.x, y: player.y + FOLLOW_DISTANCE };
  drawSky(target, palette);
  drawGround(target, world, camera, palette);

  const farthest = camera.y - palette.hazeTo;
  let playerDrawn = false;
  const firstRow = Math.max(0, Math.floor(farthest / TILE));
  const lastRow = Math.min(scenery.length - 1, Math.floor((camera.y - NEAREST_DEPTH) / TILE));
  for (let row = firstRow; row <= lastRow; row++) {
    for (const prop of scenery[row] ?? []) {
      if (!playerDrawn && prop.y > player.y) {
        drawPlayer(target, player, palette);
        playerDrawn = true;
      }
      const isAlarmed = prop.sprite === SCENERY.stake && isBesideClosed(closed, prop.x, prop.y);
      const shown = isAlarmed ? { ...prop, sprite: SCENERY.alarmStake } : prop;
      drawProp(target, camera, shown, palette, playerDrawn);
    }
  }
  if (player.standing && !player.isInside) drawTileMarks(target, camera, player.standing, palette);
  drawPlayer(target, player, palette, playerDrawn ? PLAYER_ALWAYS_VISIBLE_ROWS : Infinity);
}

function drawSky(target: Uint32Array, palette: Palette): void {
  const height = LENS.horizonY - TOP_BAR_HEIGHT;
  for (let y = TOP_BAR_HEIGHT; y <= LENS.horizonY; y++) {
    // Whole bands of colour rather than a smooth blend.
    const band = Math.floor(((y - TOP_BAR_HEIGHT) / height) * 8) / 8;
    target.fill(palette.sky(band), y * SCREEN.width, (y + 1) * SCREEN.width);
  }
  if (palette.star === null) return;
  for (let i = 0; i < 28; i++) {
    const x = hash(i, 0, 30) % SCREEN.width;
    const y = TOP_BAR_HEIGHT + (hash(i, 1, 30) % (height - 6));
    target[y * SCREEN.width + x] = palette.star;
  }
}

/** Size of the repeating patch of open sea shown beyond the edge of the map. */
const PATCH = 128;
const OPEN_SEA = Uint8Array.from({ length: PATCH * PATCH }, (_, i) =>
  seaInk(i % PATCH, Math.floor(i / PATCH), 255),
);

const QUADRANT = CONFIG.map.quadrantTiles * TILE;

const isClosedAt = (closed: readonly boolean[], x: number, y: number): boolean => {
  const { quadrants } = CONFIG.map;
  const column = Math.floor(x / QUADRANT);
  const row = Math.floor(y / QUADRANT);
  const onMap = column >= 0 && column < quadrants && row >= 0 && row < quadrants;
  return onMap && closed[row * quadrants + column] === true;
};

/** Whether a closed zone lies within `reach` ground pixels of a point on a quadrant boundary. */
const isBesideClosed = (closed: readonly boolean[], x: number, y: number, reach = 1): boolean =>
  isClosedAt(closed, x - reach, y - reach) ||
  isClosedAt(closed, x + reach, y - reach) ||
  isClosedAt(closed, x - reach, y + reach) ||
  isClosedAt(closed, x + reach, y + reach);

const isNearBoundary = (value: number, reach: number): boolean => {
  const inside = value & (QUADRANT - 1);
  return inside < reach || inside >= QUADRANT - reach;
};

/** One straight run of ground samples per screen row, as Mode 7 did. */
function drawGround(
  target: Uint32Array,
  { ground, closed }: World,
  camera: Camera,
  palette: Palette,
): void {
  for (let y = LENS.horizonY + 1; y < VIEW_HEIGHT; y++) {
    const depth = depthOfRow(LENS, y);
    const step = 1 / scaleAtDepth(LENS, depth);
    const haze = hazeLevel(palette, depth) * PALETTE_SIZE;
    const shrink = Math.min(ground.levels.length - 1, Math.max(0, Math.round(Math.log2(step))));
    const { width, height, pixels } = ground.levels[shrink] as Ground['levels'][number];

    const groundY = Math.floor(camera.y - depth);
    const row = groundY >> shrink;
    const rowOnMap = row >= 0 && row < height;
    // Closed zones get an unbroken line, kept from thinning out with distance.
    const lineReach = Math.max(2, step);
    const rowOnLine = isNearBoundary(groundY, lineReach);
    let groundX = camera.x - LENS.centreX * step;
    for (let x = 0; x < SCREEN.width; x++, groundX += step) {
      const whole = Math.floor(groundX);
      const column = whole >> shrink;
      let ink =
        rowOnMap && column >= 0 && column < width
          ? pixels[row * width + column]
          : OPEN_SEA[(groundY & (PATCH - 1)) * PATCH + (whole & (PATCH - 1))];
      if ((rowOnLine || isNearBoundary(whole, lineReach)) && (ink as number) > INK.foam1) {
        if (isBesideClosed(closed, whole, groundY, lineReach)) ink = INK.zoneLine;
      }
      target[y * SCREEN.width + x] = palette.lookup[haze + (ink as number)] as number;
    }
  }
}

function drawProp(
  target: Uint32Array,
  camera: Camera,
  { x, y, sprite }: Scenery[number][number],
  palette: Palette,
  inFront: boolean,
): void {
  const depth = camera.y - y;
  if (depth < NEAREST_DEPTH) return;
  const halfView = LENS.centreX / scaleAtDepth(LENS, depth);
  if (Math.abs(x - camera.x) > halfView + SCENERY_REACH) return;
  const haze = hazeLevel(palette, depth);
  const at = toScreen(LENS, camera, { x, y });
  if (at) drawUpright(target, sprite, at, at.scale, haze * PALETTE_SIZE, palette, { clearing: inFront });
}

const CORNERS = {
  northWest: { x: 0, y: 0 },
  northEast: { x: TILE, y: 0 },
  southWest: { x: 0, y: TILE },
  southEast: { x: TILE, y: TILE },
} as const;
const SIDES: Readonly<Record<Direction, readonly [Point, Point]>> = {
  north: [CORNERS.northWest, CORNERS.northEast],
  east: [CORNERS.northEast, CORNERS.southEast],
  south: [CORNERS.southWest, CORNERS.southEast],
  west: [CORNERS.northWest, CORNERS.southWest],
};

/** Corner marks around the player's own tile, with a solid line along each blocked side. */
function drawTileMarks(
  target: Uint32Array,
  camera: Camera,
  { tile, blocked }: Standing,
  palette: Palette,
): void {
  const steps = TILE * 2;
  for (const [side, [from, to]] of Object.entries(SIDES)) {
    const isBlocked = blocked.includes(side as Direction);
    const colour = palette.lookup[isBlocked ? INK.tileBlocked : INK.tileMark] as number;
    for (let i = 0; i <= steps; i++) {
      if (!isBlocked && i > 6 && i < steps - 6) continue;
      const at = toScreen(LENS, camera, {
        x: tile.x * TILE + from.x + ((to.x - from.x) * i) / steps,
        y: tile.y * TILE + from.y + ((to.y - from.y) * i) / steps,
      });
      if (!at) continue;
      const pixel = Math.round(at.y) * SCREEN.width + Math.round(at.x);
      target[pixel] = colour;
      if (isBlocked) {
        target[pixel + 1] = colour;
        target[pixel + SCREEN.width] = colour;
      }
    }
  }
}

/** The player is always the same distance away, so is drawn at exactly the size of the art. */
function drawPlayer(target: Uint32Array, player: Walker, palette: Palette, rows = Infinity): void {
  if (player.isInside) return;
  const at = { x: LENS.centreX, y: PLAYER_ROW };
  drawUpright(target, PLAYER[player.facing][player.frame], at, 1, 0, palette, { rows });
}

/**
 * Draw a sprite with its bottom middle at `foot`: optionally only its top `rows`, or with every
 * other pixel missing in the clearing around the player.
 */
function drawUpright(
  target: Uint32Array,
  { width, height, pixels }: Sprite,
  foot: Point,
  scale: number,
  haze: number,
  palette: Palette,
  { rows = Infinity, clearing = false }: { rows?: number; clearing?: boolean } = {},
): void {
  const drawnWidth = Math.max(1, Math.round(width * scale));
  const drawnHeight = Math.max(1, Math.round(height * scale));
  const left = Math.round(foot.x - drawnWidth / 2);
  const top = Math.round(foot.y) - drawnHeight;
  const toX = Math.min(drawnWidth, SCREEN.width - left);
  const toY = Math.min(drawnHeight, VIEW_HEIGHT - top);
  for (let y = Math.max(0, -top); y < toY; y++) {
    const row = Math.floor(((y + 0.5) * height) / drawnHeight);
    if (row >= rows) return;
    for (let x = Math.max(0, -left); x < toX; x++) {
      const ink = pixels[row * width + Math.floor(((x + 0.5) * width) / drawnWidth)] as number;
      if (ink !== 0 && !(clearing && (x + y) % 2 === 0 && isInClearing(left + x, top + y))) {
        target[(top + y) * SCREEN.width + left + x] = palette.lookup[haze + ink] as number;
      }
    }
  }
}

function isInClearing(x: number, y: number): boolean {
  const across = x - LENS.centreX;
  const down = y - PLAYER_ROW;
  return (
    across >= CLEARING.left &&
    across <= CLEARING.right &&
    down >= CLEARING.top &&
    down <= CLEARING.bottom
  );
}
