import { rowsFor } from './glyphs.ts';

const SPACE_WIDTH = 3;
const GAP = 1;

const widthOf = (character: string): number =>
  character === ' ' ? SPACE_WIDTH : (rowsFor(character)[0]?.length ?? 0);

export function textWidth(text: string): number {
  return [...text].reduce((width, character) => width + widthOf(character) + GAP, -GAP);
}

/** Draw text with its top left at `x`, `y` and return the x position just after it. */
export function drawText(
  context: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  colour: string,
): number {
  context.fillStyle = colour;
  for (const character of text) {
    if (character !== ' ') {
      rowsFor(character).forEach((row, down) => {
        for (let across = 0; across < row.length; across++) {
          if (row[across] === '#') context.fillRect(x + across, y + down, 1, 1);
        }
      });
    }
    x += widthOf(character) + GAP;
  }
  return x;
}
