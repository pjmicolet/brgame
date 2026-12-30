/** Layout of the native-resolution screen, in pixels. */
export const SCREEN = { width: 256, height: 224 } as const;

/** The parts that the frame leaves open. Every screen uses the same left and right edges. */
const SIDE = 8;
const TOP = 6;
const BOTTOM = SCREEN.height - TOP;
const WIDTH = SCREEN.width - SIDE * 2;
/** Steel between a picture and the panel under it. */
const DIVIDER = 5;
/** Time and place, along the top of a picture. */
export const STRIP_HEIGHT = 13;

/** The picture of anything seen through the player's own eyes, and the panel under it. */
export const WINDOW = { left: SIDE, top: TOP, width: WIDTH, height: 120 } as const;
export const TEXT_PANEL = panelBelow(WINDOW.top + WINDOW.height);
/** All of it, for screens that are one thing. */
export const PAGE = { left: SIDE, top: TOP, width: WIDTH, height: BOTTOM - TOP } as const;

/** The line of keys, at the bottom of the frame. */
export const HINT_Y = BOTTOM - 9;
/** From one row of the group table to the next. */
export const ROW = 10;
/** Rows of the group table outside of a fight, below the first headings: companions have some of their own. */
export const tableRows = (companions: number): number => (companions > 0 ? companions + 2 : 1);
/** The top of the headings of the group table. Its last row always sits right above the keys. */
export const tableTop = (rows: number): number => HINT_Y - 11 - rows * ROW;

/** The map has nothing but the group table under it, so its picture goes further down. */
export function mapLayout(companions: number): { picture: Box; panel: Box } {
  const bottom = tableTop(tableRows(companions)) - 5 - DIVIDER;
  return { picture: { left: SIDE, top: TOP, width: WIDTH, height: bottom - TOP }, panel: panelBelow(bottom) };
}
/** Bottom edge of the world view, with nobody else in the table. */
export const VIEW_HEIGHT = tableTop(1) - 5 - DIVIDER;

function panelBelow(bottom: number): Box {
  const top = bottom + DIVIDER;
  return { left: SIDE, top, width: WIDTH, height: BOTTOM - top };
}

/** Ground pixels along each side of a tile. */
export const TILE = 16;

export interface Point {
  x: number;
  y: number;
}

export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

/**
 * The game pixel under a point on the page, given where the canvas is on the page. Phaser cannot
 * work this out itself, because `fitToWindow` scales the canvas without telling it.
 */
export function toGamePixel(canvas: Box, page: Point): Point {
  return {
    x: Math.floor(((page.x - canvas.left) * SCREEN.width) / canvas.width),
    y: Math.floor(((page.y - canvas.top) * SCREEN.height) / canvas.height),
  };
}
