import { rowsFor, textWidth, widthOf, GAP } from '../glyphs.ts';
import { hash, noise } from '../noise.ts';
import type { ColourName } from '../palette.ts';
import { DARK_WOOD, ENAMEL, METAL, WOOD, type Sketch } from '../sketch.ts';
import { WALL_ART } from './crawlView.ts';

/** Things on the walls, painted at 128 by 107 pixels for each tile. The eyes are 43 pixels from the top. */

export type Decor = (s: Sketch) => void;

const { width: WIDTH, height: HEIGHT } = WALL_ART;

export function write(s: Sketch, text: string, x: number, y: number, colour: ColourName, size = 1): void {
  for (const character of text) {
    if (character !== ' ') {
      rowsFor(character).forEach((row, down) =>
        [...row].forEach((dot, across) => {
          if (dot === '#') s.rect(x + across * size, y + down * size, size, size, colour);
        }),
      );
    }
    x += (widthOf(character) + GAP) * size;
  }
}

/** A plate with the name of a room, centred. */
export function namePlate(s: Sketch, text: string, y: number, back: ColourName, front: ColourName): void {
  const width = textWidth(text) + 8;
  const x = (WIDTH - width) >> 1;
  s.rect(x - 1, y - 1, width + 2, 14, 'ink');
  s.rect(x, y, width, 12, back);
  write(s, text, x + 4, y + 3, front);
}

export const window: Decor = (s) => {
  s.box(22, 16, 84, 60, ENAMEL);
  s.rect(26, 20, 76, 52, 'skyLow');
  s.rect(26, 20, 76, 14, 'cloud');
  s.each((x, y) => {
    if (x < 26 || x >= 102 || y < 20 || y >= 72) return null;
    const tops = 46 + noise(x / 9, 1, 11) * 14;
    return y > tops ? (noise(x / 4, y / 4, 12) > 0.5 ? 'leaf' : 'leafLight') : null;
  });
  s.rect(62, 20, 4, 52, 'metalLight');
  s.rect(65, 20, 1, 52, 'metalDark');
  s.rect(26, 38, 76, 3, 'metalLight');
  s.rect(26, 40, 76, 1, 'metalDark');
  s.rect(17, 76, 94, 5, 'sheet');
  s.rect(17, 81, 94, 1, 'ink');
};

/** The panes are out, and something grew in. */
export const brokenWindow: Decor = (s) => {
  window(s);
  s.shape([[67, 42], [101, 42], [101, 71], [90, 60], [82, 70], [74, 56], [67, 66]], 'cloud');
  s.line([68, 64], [78, 52], 'ink');
  s.line([80, 68], [90, 55], 'ink');
  for (let i = 0; i < 7; i++) {
    const x = 24 + i * 4;
    s.line([x, 18], [x + 3 - (i % 3) * 3, 34 + ((i * 17) % 32)], 'leafDark', 2);
    s.oval(x + 2, 28 + ((i * 17) % 32), 3, 2, 'leaf');
  }
};

export const boarded: Decor = (s) => {
  s.box(24, 14, 80, 62, METAL);
  s.rect(28, 18, 72, 54, 'hole');
  s.rect(28, 30, 72, 2, 'skyLow');
  s.rect(28, 52, 72, 1, 'skyLow');
  for (const [y, tilt] of [[17, 3], [33, -3], [53, 2]] as const) {
    s.shape([[16, y], [112, y + tilt], [112, y + tilt + 14], [16, y + 14]], 'woodDark');
    s.shape([[17, y + 1], [111, y + tilt + 1], [111, y + tilt + 11], [17, y + 11]], 'wood');
    s.line([20, y + 5], [106, y + tilt + 5], 'woodDark');
    for (const x of [20, 107]) s.rect(x, y + (x > 60 ? tilt : 0) + 5, 2, 2, 'ink');
  }
};

/** Papers pinned to cork. */
export const notices =
  (seed: number, isTorn = false): Decor =>
  (s) => {
    s.box(20, 18, 88, 50, WOOD);
    s.rect(24, 22, 80, 42, 'strawDark');
    s.speckle(24, 22, 80, 42, 'earth', 20, seed);
    const inks: ColourName[] = ['paper', 'sheet', 'straw', 'mint', 'paperRose'];
    for (let i = 0; i < 7; i++) {
      if (isTorn && i % 3 === 1) continue;
      const [x, y] = [27 + (i % 4) * 19 + (hash(i, seed) % 4), i < 4 ? 25 : 45];
      const [w, h] = [13 + (hash(i, seed, 2) % 5), 13 + (hash(i, seed, 3) % 5)];
      s.rect(x + 1, y + 1, w, h, 'earthDark');
      s.rect(x, y, w, h, inks[hash(i, seed, 4) % inks.length] as ColourName);
      for (let line = 4; line < h - 2; line += 3) s.rect(x + 2, y + line, w - 4 - (line % 4), 1, 'metalDark');
      s.rect(x + (w >> 1), y, 2, 2, 'clothRed');
    }
    if (isTorn) {
      s.shape([[84, 60], [98, 58], [102, 88], [86, 90]], 'paper');
      for (let y = 64; y < 86; y += 4) s.rect(88, y, 10, 1, 'metalDark');
    }
  };

const sheetOnWall = (s: Sketch, x: number, y: number, w: number, h: number, paper: ColourName) => {
  s.rect(x - 1, y - 1, w + 2, h + 2, 'ink');
  s.rect(x, y, w, h, paper);
  s.shape([[x + w - 7, y + h], [x + w, y + h - 7], [x + w, y + h]], 'sheetDark');
};

/** Rows of ever smaller letters. */
export const eyeChart: Decor = (s) => {
  sheetOnWall(s, 40, 14, 48, 64, 'sheet');
  write(s, 'E', 57, 18, 'ink', 3);
  write(s, 'F P', 50, 42, 'ink', 2);
  write(s, 'T O Z', 53, 58, 'ink');
  s.rect(48, 69, 32, 2, 'clothRed');
  s.rect(48, 73, 26, 1, 'mintDark');
};

/** A person with and without skin. */
export const anatomy: Decor = (s) => {
  sheetOnWall(s, 30, 12, 68, 70, 'paper');
  for (const [x, flesh, inside] of [[48, 'skin', false], [80, 'clothRed', true]] as const) {
    s.oval(x, 22, 5, 6, flesh);
    s.rect(x - 2, 27, 5, 4, flesh);
    s.shape([[x - 9, 31], [x + 10, 31], [x + 7, 52], [x - 6, 52]], flesh);
    s.line([x - 9, 32], [x - 13, 50], flesh, 3);
    s.line([x + 8, 32], [x + 12, 50], flesh, 3);
    s.line([x - 4, 52], [x - 5, 77], flesh, 4);
    s.line([x + 2, 52], [x + 3, 77], flesh, 4);
    if (inside) {
      for (let y = 34; y < 46; y += 3) s.line([x - 6, y], [x + 7, y], 'paper');
      s.line([x, 28], [x, 52], 'paper', 2);
    }
  }
};

/** Bones on dark film, lit from behind. */
export const films: Decor = (s) => {
  s.box(14, 18, 100, 52, METAL);
  for (const x of [18, 67]) {
    s.rect(x, 22, 43, 44, 'glass');
    s.rect(x + 4, 25, 35, 38, 'jacketDark');
  }
  for (let i = 0; i < 6; i++) {
    s.line([39, 29 + i * 5], [27 + (i % 2), 32 + i * 5], 'glass');
    s.line([40, 29 + i * 5], [51 - (i % 2), 32 + i * 5], 'glass');
  }
  s.rect(38, 26, 3, 36, 'sheet');
  for (let i = 0; i < 4; i++) s.line([80 + i * 6, 44], [76 + i * 8, 28 + Math.abs(i - 1.5) * 4], 'sheet', 2);
  s.shape([[79, 45], [101, 45], [96, 61], [83, 61]], 'glass');
  s.line([79, 47], [73, 38], 'sheet', 2);
};

/** Black blades in a yellow triangle. */
export const radiation: Decor = (s) => {
  s.shape([[64, 12], [104, 76], [24, 76]], 'ink');
  s.shape([[64, 18], [98, 73], [30, 73]], 'brass');
  s.each((x, y) => {
    const [dx, dy] = [x - 64, y - 55];
    const far = Math.hypot(dx, dy);
    if (far < 3) return 'ink';
    if (far < 5 || far > 15) return null;
    const turn = ((Math.atan2(dy, dx) / Math.PI) * 180 + 360) % 120;
    return turn < 60 ? 'ink' : null;
  });
};

export const clock =
  (hour: number, minute: number): Decor =>
  (s) => {
    s.oval(64, 32, 21, 21, 'ink');
    s.oval(64, 32, 19, 19, 'metal');
    s.oval(64, 32, 16, 16, 'sheet');
    for (let i = 0; i < 12; i++) {
      const angle = (i * Math.PI) / 6;
      s.rect(Math.round(63.5 + Math.sin(angle) * 13), Math.round(31.5 - Math.cos(angle) * 13), 2, 2, 'ink');
    }
    const hand = (part: number, length: number, thick: number) => {
      const angle = part * Math.PI * 2;
      s.line([64, 32], [64 + Math.sin(angle) * length, 32 - Math.cos(angle) * length], 'ink', thick);
    };
    hand((hour + minute / 60) / 12, 8, 2);
    hand(minute / 60, 12, 1);
    s.rect(63, 31, 3, 3, 'clothRed');
  };

export const extinguisher: Decor = (s) => {
  s.rect(34, 24, 22, 18, 'clothRed');
  s.rect(35, 25, 20, 16, 'fruit');
  s.shape([[45, 27], [50, 37], [40, 37]], 'sheet');
  s.box(38, 54, 14, 34, { light: 'fruit', main: 'clothRed', dark: 'clothRedDark' });
  s.rect(40, 63, 10, 8, 'paper');
  s.rect(43, 48, 4, 6, 'metalDark');
  s.rect(40, 46, 12, 3, 'ink');
  s.line([51, 48], [57, 66], 'ink', 2);
};

export const radiator: Decor = (s) => {
  for (let i = 0; i < 9; i++) s.box(24 + i * 9, 62, 8, 34, { light: 'sheet', main: 'plaster', dark: 'plasterDark' });
  s.rect(20, 67, 88, 2, 'plasterDark');
  s.rect(20, 90, 88, 2, 'plasterDark');
  s.line([106, 92], [106, 106], 'metalDark', 3);
  s.speckle(24, 80, 84, 16, 'rockDark', 9);
};

/** Names with arrows, on a dark board. */
export const directory =
  (title: string, lines: readonly string[], back: ColourName = 'jacketDark'): Decor =>
  (s) => {
    const height = 17 + lines.length * 12;
    s.box(18, 14, 92, height, { light: 'metalLight', main: back, dark: 'metalDark' });
    write(s, title, 24, 18, 'brass');
    s.rect(23, 27, 82, 1, 'metal');
    lines.forEach((line, i) => {
      const y = 31 + i * 12;
      const isLeft = line.startsWith('<');
      const isRight = line.endsWith('>');
      const name = line.replace(/^< | >$/g, '');
      write(s, name, isLeft ? 36 : 24, y, 'sheet');
      const [tip, tail] = isLeft ? [23, 27] : [104, 100];
      if (isLeft || isRight) {
        s.shape([[tip, y + 3.5], [tail, y - 0.5], [tail, y + 7.5]], 'brass');
        s.rect(Math.min(tail, tail + (isLeft ? 0 : -5)), y + 3, 6, 2, 'brass');
      }
    });
  };

export const phone: Decor = (s) => {
  s.box(40, 20, 48, 46, { light: 'clothBlue', main: 'clothBlueDark', dark: 'jacketDark' });
  s.box(46, 26, 12, 32, { light: 'steel', main: 'hole', dark: 'ink' });
  for (let i = 0; i < 12; i++) s.rect(64 + (i % 3) * 6, 36 + Math.floor(i / 3) * 6, 4, 4, 'metalLight');
  s.rect(64, 27, 16, 5, 'leafDeep');
  for (let y = 58; y < 86; y++) s.rect(50 + Math.round(Math.sin(y / 3) * 3), y, 2, 1, 'ink');
  s.rect(46, 84, 5, 9, 'hole');
};

const MISSING = { full: 0.42, some: 0.6 } as const;
/** Tiles gone from the wall, and lying under it. */
export const brokenTiles =
  (seed: number, amount: keyof typeof MISSING = 'some'): Decor =>
  (s) => {
    s.each((x, y) => {
      const [column, row] = [x >> 4, y >> 4];
      const edge = Math.min(column + 1, 8 - column, 6) / 4;
      if (row > 5 || noise(column / 1.7, row / 1.7, seed) + 0.12 - edge * 0.16 < MISSING[amount]) return null;
      if (x % 16 === 0 || y % 16 === 0) return 'concreteDark';
      return noise(x / 5, y / 5, seed + 1) > 0.6 ? 'rockDark' : 'rockMid';
    });
    for (let i = 0; i < 9; i++) {
      const x = 8 + (hash(i, seed) % 108);
      s.shape([[x, 106], [x + 3, 99], [x + 10, 101], [x + 12, 106]], i % 2 ? 'tileLight' : 'tile');
    }
  };

/** Plaster off, with the bricks behind it. */
export const bareBricks =
  (seed: number, centre = 64, size = 34): Decor =>
  (s) =>
    s.each((x, y) => {
      const far = Math.hypot((x - centre) / size, (y - 50) / (size * 0.95)) + (noise(x / 9, y / 9, seed) - 0.5) * 0.7;
      if (far > 1) return far < 1.07 ? 'plasterDark' : null;
      const course = Math.floor(y / 8);
      const shift = (course % 2) * 9;
      if (y % 8 === 0 || (x + shift) % 18 === 0) return 'mortar';
      return hash(Math.floor((x + shift) / 18), course, seed) % 3 === 0 ? 'brickDark' : 'brick';
    });

/** Water that came down from above, in streaks. */
export const damp =
  (seed: number, colour: ColourName = 'strawDark', edge: ColourName = 'earth'): Decor =>
  (s) =>
    s.each((x, y) => {
      const reach = (0.25 + noise(x / 11, 3, seed) * 0.75) * 92 * Math.min(1, x / 24, (WIDTH - x) / 24);
      if (y > reach) return null;
      if (reach - y < 2) return edge;
      return noise(x / 3.5, y / 30, seed + 1) > 0.42 ? colour : null;
    });

export const crack = (seed: number): Decor => (s) => {
  let [x, y] = [30 + (hash(seed, 1) % 50), 0];
  while (y < 88) {
    const next: [number, number] = [x + (hash(seed, y, 2) % 17) - 6, y + 5 + (hash(seed, y, 3) % 8)];
    s.line([x, y], next, 'ink', 2);
    if (hash(seed, y, 4) % 3 === 0) s.line(next, [next[0] - 14, next[1] + 9], 'ink');
    [x, y] = next;
  }
};

/** A letter as tall as a person, for the part of the building. */
export const bigLetter =
  (letter: string, colour: ColourName, shadow: ColourName): Decor =>
  (s) => {
    const size = 9;
    const x = (WIDTH - textWidth(letter) * size) >> 1;
    write(s, letter, x + 3, 21, shadow, size);
    write(s, letter, x, 18, colour, size);
  };

export const lockers =
  (paint: { light: ColourName; main: ColourName; dark: ColourName }, opened: number): Decor =>
  (s) => {
    for (let i = 0; i < 4; i++) {
      const x = 8 + i * 28;
      s.box(x, 14, 28, 92, paint);
      if (i === opened) {
        s.rect(x + 3, 17, 22, 86, 'hole');
        s.rect(x + 3, 34, 22, 2, paint.dark);
        s.shape([[x + 8, 37], [x + 17, 37], [x + 19, 70], [x + 6, 70]], 'sheetDark');
        s.shape([[x, 15], [x + 6, 20], [x + 6, 100], [x, 105]], paint.light);
        continue;
      }
      for (let y = 22; y < 34; y += 4) s.rect(x + 7, y, 14, 2, 'ink');
      s.rect(x + 21, 54, 3, 8, 'metalLight');
    }
  };

/** Where surgeons scrub their hands. */
export const basins: Decor = (s) => {
  s.box(10, 14, 108, 34, METAL);
  s.rect(13, 17, 102, 28, 'tileDark');
  s.line([20, 42], [44, 18], 'tile', 3);
  s.line([70, 42], [94, 18], 'tile', 3);
  for (const x of [14, 68]) {
    s.box(x, 62, 46, 20, ENAMEL);
    s.oval(x + 23, 67, 18, 3, 'metalDark');
    s.rect(x + 21, 52, 4, 10, 'metal');
    s.rect(x + 15, 52, 16, 2, 'metalLight');
    s.rect(x + 20, 82, 6, 24, 'metalDark');
  }
};

export const handrail: Decor = (s) => {
  s.rect(0, 55, WIDTH, 5, 'woodLight');
  s.rect(0, 59, WIDTH, 2, 'woodDark');
  for (const x of [18, 64, 110]) s.rect(x, 60, 4, 6, 'metalDark');
};

export const both =
  (...parts: Decor[]): Decor =>
  (s) =>
    parts.forEach((part) => part(s));

export const pipes =
  (heights: readonly number[], isRusty = false): Decor =>
  (s) => {
    for (const y of heights) {
      const [light, main, dark]: ColourName[] = isRusty ? ['roof', 'brick', 'brickDark'] : ['metalLight', 'metal', 'metalDark'];
      s.rect(0, y, WIDTH, 8, 'ink');
      s.rect(0, y + 1, WIDTH, 2, light as ColourName);
      s.rect(0, y + 3, WIDTH, 2, main as ColourName);
      s.rect(0, y + 5, WIDTH, 2, dark as ColourName);
      for (const x of [22, 86]) s.box(x + (y % 20), y - 2, 8, 12, METAL);
    }
  };

/** Upright pipes with a red wheel. */
export const valve: Decor = (s) => {
  for (const x of [38, 80]) {
    s.rect(x, 0, 12, HEIGHT, 'ink');
    s.rect(x + 1, 0, 3, HEIGHT, 'metalLight');
    s.rect(x + 4, 0, 4, HEIGHT, 'metal');
    s.rect(x + 8, 0, 3, HEIGHT, 'metalDark');
    for (const y of [12, 84]) s.box(x - 2, y, 16, 7, METAL);
  }
  s.oval(44, 48, 17, 17, 'ink');
  s.oval(44, 48, 15, 15, 'clothRed');
  s.oval(44, 48, 10, 10, 'metalDark');
  s.rect(42, 34, 4, 28, 'clothRed');
  s.rect(30, 46, 28, 4, 'clothRed');
  s.oval(44, 48, 4, 4, 'fruit');
};

export const fuses: Decor = (s) => {
  s.box(34, 14, 60, 64, { light: 'metal', main: 'steel', dark: 'ink' });
  s.rect(39, 20, 50, 52, 'hole');
  for (let i = 0; i < 15; i++) {
    const [x, y] = [43 + (i % 5) * 9, 24 + Math.floor(i / 5) * 12];
    s.rect(x, y, 6, 9, 'sheetDark');
    s.rect(x + 2, y + (hash(i, 9) % 2 ? 1 : 5), 2, 3, 'ink');
  }
  s.line([50, 60], [44, 90], 'clothRed', 2);
  s.line([64, 60], [70, 84], 'brass', 2);
  s.line([78, 60], [75, 96], 'ink', 2);
  s.shape([[94, 15], [108, 21], [108, 72], [94, 77]], 'metalDark');
};

/** Seats fixed to the wall, one of them gone. */
export const seats: Decor = (s) => {
  for (const x of [10, 38, 94]) {
    s.box(x, 50, 24, 20, { light: 'straw', main: 'brass', dark: 'strawDark' });
    s.box(x - 1, 72, 26, 7, { light: 'brass', main: 'strawDark', dark: 'earth' });
  }
  s.rect(4, 80, 120, 3, 'metalDark');
  for (const x of [14, 62, 110]) s.rect(x, 82, 3, 24, 'metalDark');
};

/** Boats on a calm sea, as hangs in every hospital. */
export const seascape: Decor = (s) => {
  s.box(24, 12, 80, 52, { light: 'brass', main: 'strawDark', dark: 'woodDark' });
  s.rect(29, 17, 70, 42, 'skyLow');
  s.oval(80, 27, 5, 5, 'line');
  s.rect(29, 40, 70, 19, 'sea');
  for (let i = 0; i < 9; i++) s.rect(31 + ((i * 23) % 60), 43 + ((i * 5) % 15), 8, 1, 'shallows');
  s.shape([[46, 22], [46, 38], [34, 38]], 'sheet');
  s.shape([[48, 25], [48, 38], [57, 38]], 'sheetDark');
  s.shape([[33, 40], [60, 40], [55, 46], [38, 46]], 'clothRed');
};

/** A mountain with snow. */
export const landscape: Decor = (s) => {
  s.box(30, 10, 68, 56, DARK_WOOD);
  s.rect(35, 15, 58, 46, 'skyHigh');
  s.shape([[35, 50], [62, 22], [93, 52], [93, 61], [35, 61]], 'clothBlue');
  s.shape([[53, 31], [62, 22], [73, 33], [66, 36], [61, 32], [57, 36]], 'sheet');
  s.rect(35, 52, 58, 9, 'leafDark');
  for (let i = 0; i < 8; i++) s.shape([[37 + i * 7, 56], [40 + i * 7, 46], [43 + i * 7, 56]], 'leafDeep');
};

/** The counter window of the pharmacy, with its shutter down. */
export const hatch: Decor = (s) => {
  s.rect(10, 8, 108, 14, 'mintDark');
  write(s, 'Pharmacy', 46, 12, 'sheet');
  s.rect(18, 13, 12, 4, 'sheet');
  s.rect(22, 9, 4, 12, 'sheet');
  s.box(14, 24, 100, 46, METAL);
  for (let y = 27; y < 67; y += 5) s.rect(17, y, 94, 1, 'metalDark');
  s.shape([[70, 58], [84, 52], [98, 60], [104, 68], [66, 68]], 'hole');
  s.box(8, 70, 112, 7, WOOD);
};

/** A pane into the next room, with its blinds down. */
export const blinds =
  (cloth: ColourName, shadow: ColourName): Decor =>
  (s) => {
    s.box(14, 18, 100, 46, WOOD);
    s.rect(18, 22, 92, 38, 'hole');
    for (let y = 22; y < 60; y += 4) {
      const sag = y > 44 ? Math.floor((y - 44) / 3) : 0;
      s.shape([[18, y], [110, y + sag], [110, y + sag + 3], [18, y + 3]], cloth);
      s.line([18, y + 2], [109, y + sag + 2], shadow);
    }
  };

export const smear: Decor = (s) => {
  s.shape([[30, 48], [44, 42], [96, 70], [100, 84], [84, 82]], 'clothRedDark');
  for (let i = 0; i < 6; i++) s.line([84 + i * 3, 74], [85 + i * 3, 84 + ((i * 7) % 16)], 'clothRedDark', 2);
  s.speckle(30, 40, 80, 60, 'earthDark', 25, 5);
};

/** Doors for the dead, with a number on each. */
export const drawers =
  (from: number, opened = -1): Decor =>
  (s) => {
    s.rect(0, 8, WIDTH, 96, 'ink');
    for (let i = 0; i < 6; i++) {
      const [x, y] = [2 + (i % 2) * 63, 10 + Math.floor(i / 2) * 31];
      if (i === opened) {
        s.box(x, y, 61, 29, { light: 'metalDark', main: 'hole', dark: 'ink' });
        s.rect(x + 8, y + 18, 45, 4, 'metal');
        continue;
      }
      s.box(x, y, 61, 29, METAL);
      s.rect(x + 5, y + 5, 16, 11, 'sheet');
      write(s, String(from + i), x + 7, y + 7, 'ink');
      s.box(x + 40, y + 12, 15, 6, { light: 'sheet', main: 'metalLight', dark: 'ink' });
    }
  };

/** Boxes and folders from end to end. */
export const archive =
  (seed: number): Decor =>
  (s) => {
    s.rect(4, 6, 120, 100, 'woodDeep');
    for (const floor of [30, 54, 78, 102]) {
      for (let x = 7, i = 0; x < 116; i++) {
        const thick = 5 + (hash(i, floor, seed) % 8);
        const tall = 13 + (hash(i, floor, seed + 1) % 7);
        const ink = (['sheetDark', 'paper', 'clothBlue', 'strawDark', 'clothRedDark'] as const)[hash(i, floor, seed + 2) % 5] as ColourName;
        if (hash(i, floor, seed + 3) % 6 !== 0) {
          s.rect(x, floor - tall, thick, tall, ink);
          s.rect(x + thick - 1, floor - tall, 1, tall, 'ink');
          if (thick > 7) s.rect(x + 2, floor - tall + 4, thick - 5, 4, 'sheet');
        }
        x += thick + 1;
      }
      s.rect(4, floor, 120, 3, 'wood');
      s.rect(4, floor + 3, 120, 1, 'ink');
    }
  };

/** Bottles and boxes, most of them gone. */
export const medicine =
  (seed: number): Decor =>
  (s) => {
    s.box(6, 10, 116, 80, ENAMEL);
    for (const floor of [34, 58, 84]) {
      s.rect(9, floor - 21, 110, 21, 'tileDark');
      for (let i = 0; i < 12; i++) {
        if (hash(i, floor, seed) % 3 === 0) continue;
        const ink = (['clothRed', 'brass', 'sheet', 'mintDark', 'clothBlue'] as const)[hash(i, floor, seed + 1) % 5] as ColourName;
        const tall = 7 + (hash(i, floor, seed + 2) % 9);
        s.rect(12 + i * 9, floor - tall, 6, tall, 'ink');
        s.rect(12 + i * 9, floor - tall, 5, tall, ink);
        s.rect(12 + i * 9, floor - tall + 3, 5, 2, 'sheet');
      }
      s.rect(9, floor, 110, 2, 'metalLight');
    }
  };

/** Whoever paid for the building. */
export const portrait: Decor = (s) => {
  s.box(34, 8, 60, 72, { light: 'brass', main: 'strawDark', dark: 'woodDark' });
  s.rect(40, 14, 48, 60, 'clothRedDark');
  s.shape([[42, 74], [50, 52], [78, 52], [86, 74]], 'hole');
  s.shape([[58, 50], [70, 50], [64, 66]], 'sheet');
  s.oval(64, 38, 12, 15, 'skin');
  s.oval(64, 27, 12, 5, 'concreteLight');
  s.shape([[55, 44], [73, 44], [68, 55], [60, 55]], 'concreteLight');
  s.rect(58, 37, 3, 2, 'ink');
  s.rect(67, 37, 3, 2, 'ink');
  s.box(50, 83, 28, 8, { light: 'brass', main: 'brass', dark: 'strawDark' });
};

/** How to look after them. */
export const teeth: Decor = (s) => {
  sheetOnWall(s, 26, 16, 76, 58, 'skyLow');
  s.oval(64, 42, 30, 19, 'clothRed');
  s.oval(64, 42, 24, 13, 'hole');
  for (let i = 0; i < 6; i++) {
    s.box(41 + i * 8, 28, 8, 11, ENAMEL);
    s.box(41 + i * 8, 46, 8, 10, ENAMEL);
  }
  s.rect(38, 66, 52, 3, 'clothBlue');
};

/** White coats on hooks. */
export const coats: Decor = (s) => {
  s.box(12, 20, 104, 9, WOOD);
  for (const [i, x] of [26, 54, 98].entries()) {
    s.rect(x - 1, 23, 3, 8, 'metalLight');
    s.shape([[x - 5, 30], [x + 6, 30], [x + 12, 42], [x + 11, 84 - i * 4], [x - 10, 84 - i * 4], [x - 11, 42]], 'ink');
    s.shape([[x - 4, 31], [x + 5, 31], [x + 10, 43], [x + 9, 82 - i * 4], [x - 9, 82 - i * 4], [x - 10, 43]], i === 1 ? 'mint' : 'sheet');
    s.line([x, 34], [x, 80 - i * 4], 'sheetDark');
    s.rect(x + 3, 60, 5, 6, 'sheetDark');
  }
  s.rect(75, 23, 3, 8, 'metalLight');
};

/** A hand, and how to wash it. */
export const hands: Decor = (s) => {
  sheetOnWall(s, 36, 12, 56, 66, 'clothBlue');
  s.shape([[52, 44], [76, 44], [73, 66], [55, 66]], 'skin');
  for (const [i, x] of [52, 58, 64, 70].entries()) s.rect(x, 26 + (i % 3) * 3, 5, 22, 'skin');
  s.line([53, 54], [44, 42], 'skin', 5);
  for (const [x, y] of [[44, 24], [84, 34], [82, 58], [42, 62]] as const) {
    s.oval(x, y, 4, 4, 'glass');
    s.rect(x - 2, y - 2, 2, 2, 'sheet');
  }
};

/** A grille with a dark duct behind it. */
export const vent: Decor = (s) => {
  s.box(32, 8, 64, 38, METAL);
  s.rect(37, 13, 54, 28, 'hole');
  for (let y = 16; y < 40; y += 6) s.rect(37, y, 54, 2, 'metal');
  s.shape([[70, 13], [91, 13], [91, 41], [80, 41]], 'ink');
  s.line([58, 44], [62, 88], 'rockDark', 2);
};

/** A painted arrow as wide as the wall. */
export const arrow =
  (isLeft: boolean, colour: ColourName, shadow: ColourName): Decor =>
  (s) => {
    const paint = (offset: number, ink: ColourName) => {
      const at = (x: number) => (isLeft ? x : WIDTH - x) + offset;
      s.shape([[at(18), 44 + offset], [at(52), 20 + offset], [at(52), 68 + offset]], ink);
      s.rect(Math.min(at(52), at(108)), 35 + offset, 56, 19, ink);
    };
    paint(3, shadow);
    paint(0, colour);
    s.speckle(0, 16, WIDTH, 56, shadow, 8, 3);
  };
