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

/** Draw the canvas at a whole number of device pixels per game pixel, centred in the window. */
export function fitToWindow(canvas: HTMLCanvasElement): void {
  const ratio = window.devicePixelRatio || 1;
  const width = window.innerWidth * ratio;
  const height = window.innerHeight * ratio;
  const scale = Math.max(1, Math.floor(Math.min(width / SCREEN.width, height / SCREEN.height)));
  const { style } = canvas;
  style.position = 'absolute';
  style.width = `${(SCREEN.width * scale) / ratio}px`;
  style.height = `${(SCREEN.height * scale) / ratio}px`;
  style.left = `${Math.max(0, Math.floor((width - SCREEN.width * scale) / 2)) / ratio}px`;
  style.top = `${Math.max(0, Math.floor((height - SCREEN.height * scale) / 2)) / ratio}px`;
}
