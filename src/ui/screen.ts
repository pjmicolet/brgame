/** Layout of the native-resolution screen, in pixels. */
export const SCREEN = { width: 256, height: 224 } as const;
export const TOP_BAR_HEIGHT = 32;
export const BOTTOM_BAR_HEIGHT = 32;
/** Bottom edge of the world view. It runs behind the top bar, but only starts being visible below it. */
export const VIEW_HEIGHT = SCREEN.height - BOTTOM_BAR_HEIGHT;

/** The framed first-person view. */
export const WINDOW = { left: 8, top: 8, width: 240, height: 120 } as const;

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
