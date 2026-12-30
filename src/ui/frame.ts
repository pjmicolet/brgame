import type { Box } from './screen.ts';
import { SCREEN } from './screen.ts';
import { PANEL, STEEL, UI } from './style.ts';

/** The one frame of the game: a steel edge around navy panels and pictures. */

type Context = CanvasRenderingContext2D;

export interface Openings {
  /** Left clear for what is drawn under it. */
  picture?: Box;
  /** Filled in for text. */
  panel?: Box;
  /** A colour for the edge of the picture, to set a screen apart. */
  accent?: string;
}

/** Fills the whole screen, apart from the picture. */
export function drawFrame(context: Context, { picture, panel, accent }: Openings): void {
  drawSteel(context, { left: 0, top: 0, ...SCREEN });
  if (picture) {
    if (accent) fill(context, grow(picture, 2), accent);
    else drawSunkEdge(context, picture);
    context.clearRect(picture.left, picture.top, picture.width, picture.height);
  }
  if (panel) drawPanel(context, panel);
}

/** Steel around a box that lies over a screen. */
const BOX_EDGE = 4;

/** A panel in an edge of its own, for menus and questions. `box` includes the edge. */
export function drawBox(context: Context, box: Box): void {
  drawSteel(context, box);
  drawPanel(context, grow(box, -BOX_EDGE));
}

/** See-through navy for text on top of a picture. */
export function drawGlass(context: Context, box: Box): void {
  fill(context, box, PANEL.glass);
}

/** A plate that stands out from what is behind it. */
function drawSteel(context: Context, box: Box): void {
  fill(context, box, STEEL.outline);
  const { left, top, width, height } = grow(box, -1);
  fill(context, { left, top, width, height }, STEEL.shade);
  fill(context, { left, top, width: width - 1, height: height - 1 }, STEEL.light);
  fill(context, grow(box, -2), STEEL.face);
}

/** An opening in the plate, so lit the other way round. */
function drawSunkEdge(context: Context, box: Box): void {
  const { left, top, width, height } = grow(box, 1);
  fill(context, { left, top, width, height }, STEEL.light);
  fill(context, { left, top, width: width - 1, height: height - 1 }, STEEL.shade);
}

function drawPanel(context: Context, box: Box): void {
  drawSunkEdge(context, box);
  const last = PANEL.bands.length - 1;
  for (let y = 0; y < box.height; y++) {
    // Every other row is a little ahead, which softens the steps between the bands.
    const band = Math.floor((y / box.height) * last + (y % 2 === 0 ? 0.35 : 0.65));
    fill(context, { left: box.left, top: box.top + y, width: box.width, height: 1 }, PANEL.bands[band] ?? UI.black);
  }
}

const grow = ({ left, top, width, height }: Box, by: number): Box => ({
  left: left - by,
  top: top - by,
  width: width + by * 2,
  height: height + by * 2,
});

function fill(context: Context, { left, top, width, height }: Box, colour: string): void {
  context.fillStyle = colour;
  context.fillRect(left, top, width, height);
}
