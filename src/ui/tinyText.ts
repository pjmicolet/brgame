import { tinyRows } from './tinyGlyphs.ts';

/** Draw capitals and digits of 3 by 5 pixels, with the top left at `x`, `y`. */
export function drawTinyText(context: CanvasRenderingContext2D, text: string, x: number, y: number, colour: string): void {
  context.fillStyle = colour;
  for (const character of text) {
    const rows = tinyRows(character);
    rows.forEach((row, down) => {
      [...row].forEach((dot, across) => {
        if (dot === '#') context.fillRect(x + across, y + down, 1, 1);
      });
    });
    x += (rows[0]?.length ?? 0) + 1;
  }
}
