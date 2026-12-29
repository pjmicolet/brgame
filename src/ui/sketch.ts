import { hash } from './noise.ts';
import { INK, type ColourName } from './palette.ts';
import type { Sprite } from './sprites.ts';

type Corner = readonly [x: number, y: number];

/** Something to paint simple shapes on, in palette indexes. Anything off the edge is left out. */
export class Sketch implements Sprite {
  readonly width: number;
  readonly height: number;
  readonly pixels: Uint8Array;

  constructor(width: number, height: number) {
    this.width = width;
    this.height = height;
    this.pixels = new Uint8Array(width * height);
  }

  /** `null` rubs out. */
  dot(x: number, y: number, colour: ColourName | null): void {
    const [column, row] = [Math.round(x), Math.round(y)];
    if (column < 0 || row < 0 || column >= this.width || row >= this.height) return;
    this.pixels[row * this.width + column] = colour ? INK[colour] : 0;
  }

  rect(x: number, y: number, width: number, height: number, colour: ColourName | null): void {
    for (let down = 0; down < height; down++) {
      for (let across = 0; across < width; across++) this.dot(x + across, y + down, colour);
    }
  }

  /** A filled box with a dark outline, lit along its top and left. */
  box(x: number, y: number, width: number, height: number, tones: Tones): void {
    this.rect(x, y, width, height, 'ink');
    this.rect(x + 1, y + 1, width - 2, height - 2, tones.main);
    this.rect(x + 1, y + 1, width - 2, 1, tones.light);
    this.rect(x + 1, y + 1, 1, height - 2, tones.light);
    this.rect(x + 1, y + height - 2, width - 2, 1, tones.dark);
    this.rect(x + width - 2, y + 1, 1, height - 2, tones.dark);
  }

  line([x0, y0]: Corner, [x1, y1]: Corner, colour: ColourName, thickness = 1): void {
    const steps = Math.max(1, Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))));
    for (let i = 0; i <= steps; i++) {
      const x = x0 + ((x1 - x0) * i) / steps;
      const y = y0 + ((y1 - y0) * i) / steps;
      this.rect(Math.round(x), Math.round(y), thickness, thickness, colour);
    }
  }

  shape(corners: readonly Corner[], colour: ColourName | null): void {
    const reach = (values: number[], size: number) =>
      [Math.max(0, Math.floor(Math.min(...values))), Math.min(size - 1, Math.ceil(Math.max(...values)))] as const;
    const [left, right] = reach(corners.map(([x]) => x), this.width);
    const [top, bottom] = reach(corners.map(([, y]) => y), this.height);
    for (let y = top; y <= bottom; y++) {
      for (let x = left; x <= right; x++) if (isWithin(corners, x, y)) this.dot(x, y, colour);
    }
  }

  oval(x: number, y: number, acrossRadius: number, downRadius: number, colour: ColourName | null): void {
    for (let down = -Math.ceil(downRadius); down <= downRadius; down++) {
      for (let across = -Math.ceil(acrossRadius); across <= acrossRadius; across++) {
        const isInside = (across / acrossRadius) ** 2 + (down / downRadius) ** 2 <= 1;
        if (isInside) this.dot(x + across, y + down, colour);
      }
    }
  }

  /** Scatter dots over what is already painted inside an area. */
  speckle(x: number, y: number, width: number, height: number, colour: ColourName, percent: number, seed = 0): void {
    for (let row = Math.max(0, y); row < Math.min(this.height, y + height); row++) {
      for (let column = Math.max(0, x); column < Math.min(this.width, x + width); column++) {
        const isPainted = this.pixels[row * this.width + column] !== 0;
        if (isPainted && hash(column, row, seed) % 100 < percent) this.dot(column, row, colour);
      }
    }
  }

  /** Paint every pixel by rule. Null leaves it as it was. */
  each(colourAt: (x: number, y: number) => ColourName | null): void {
    for (let y = 0; y < this.height; y++) {
      for (let x = 0; x < this.width; x++) {
        const colour = colourAt(x, y);
        if (colour) this.dot(x, y, colour);
      }
    }
  }
}

export interface Tones {
  light: ColourName;
  main: ColourName;
  dark: ColourName;
}

export const WOOD: Tones = { light: 'woodLight', main: 'wood', dark: 'woodDark' };
export const DARK_WOOD: Tones = { light: 'wood', main: 'woodDark', dark: 'woodDeep' };
export const METAL: Tones = { light: 'metalLight', main: 'metal', dark: 'metalDark' };
export const ENAMEL: Tones = { light: 'sheet', main: 'metalLight', dark: 'sheetDark' };

function isWithin(corners: readonly Corner[], x: number, y: number): boolean {
  let inside = false;
  corners.forEach(([x0, y0], i) => {
    const [x1, y1] = corners[(i + 1) % corners.length] as Corner;
    if (y0 > y !== y1 > y && x < ((x1 - x0) * (y - y0)) / (y1 - y0) + x0) inside = !inside;
  });
  return inside;
}
