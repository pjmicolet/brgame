import type { Sprite } from '../sprites.ts';

/** A drawing with smaller versions of itself, so that it stays calm when seen from far away. */
export interface Picture {
  /** Each half as large as the one before. */
  sizes: readonly Sprite[];
}

const SMALLEST = 6;

export function pictureOf(sprite: Sprite): Picture {
  const sizes = [sprite];
  for (let last = sprite; Math.min(last.width, last.height) >= SMALLEST * 2; ) {
    last = halved(last);
    sizes.push(last);
  }
  return { sizes };
}

/** Takes the commonest of every four pixels, as mixing would bring in new colours. */
function halved({ width, height, pixels }: Sprite): Sprite {
  const half = { width: width >> 1, height: height >> 1 };
  const small = new Uint8Array(half.width * half.height);
  for (let y = 0; y < half.height; y++) {
    for (let x = 0; x < half.width; x++) {
      const at = y * 2 * width + x * 2;
      const four = [pixels[at], pixels[at + 1], pixels[at + width], pixels[at + width + 1]] as number[];
      let best = four[(x + y) % 4] as number;
      let most = 0;
      for (const ink of four) {
        const count = four.filter((other) => other === ink).length;
        // See-through only counts if it is most of it, or thin things would vanish.
        if (count > most && (ink !== 0 || count > 2)) [best, most] = [ink, count];
      }
      if (most === 1) best = four[(x + y) % 4] || best;
      small[y * half.width + x] = best;
    }
  }
  return { ...half, pixels: small };
}

/** The size to use where `shrink` pixels of the full drawing go into one on the screen. */
export function sizeFor({ sizes }: Picture, shrink: number): Sprite {
  const level = Math.round(Math.log2(Math.max(1, shrink)));
  return sizes[Math.min(sizes.length - 1, level)] as Sprite;
}
