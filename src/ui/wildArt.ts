import type { ThingKind } from '../sim/index.ts';
import { hash, noise } from './noise.ts';
import type { ColourName } from './palette.ts';
import type { Sketch } from './sketch.ts';
import type { ThingArt } from './thingArt.ts';

/** Art for what can be searched outdoors. Once searched, things are parted, dug up or turned over. */

interface Leaves {
  light: ColourName;
  main: ColourName;
  dark: ColourName;
  deep: ColourName;
}
const BUSH: Leaves = { light: 'leafLight', main: 'leaf', dark: 'leafDark', deep: 'leafDeep' };
const FERN: Leaves = { light: 'grassLight', main: 'weed', dark: 'weedDark', deep: 'leafDeep' };

/** A clump of leaves, lit from the upper left. */
function clump(s: Sketch, x: number, y: number, radius: number, leaves: Leaves, seed: number): void {
  s.each((px, py) => {
    const dx = (px - x) / radius;
    const dy = (py - y) / (radius * 0.85);
    if (dx * dx + dy * dy + (noise(px / 3, py / 3, seed) - 0.5) * 0.8 > 1) return null;
    const light = -dx * 0.5 - dy * 0.8 + (noise(px / 1.7, py / 1.7, seed + 9) - 0.5) * 1.2;
    return light > 0.6 ? leaves.light : light > 0 ? leaves.main : light > -0.5 ? leaves.dark : leaves.deep;
  });
}

/** Blades growing up from the ground between two points. */
function blades(s: Sketch, from: number, to: number, tall: number, tones: readonly ColourName[], seed: number, lean = 0): void {
  for (let x = from; x < to; x += 2) {
    const height = tall * (0.55 + (hash(x, 0, seed) % 45) / 100);
    const sway = ((hash(x, 1, seed) % 9) - 4) * 0.8 + lean;
    const tone = tones[hash(x, 2, seed) % tones.length] as ColourName;
    s.line([x, s.height - 1], [x + sway, s.height - height], tone, hash(x, 3, seed) % 3 === 0 ? 2 : 1);
  }
}

/** A rounded rock with a lit top and cracks. */
function rock(s: Sketch, x: number, y: number, across: number, down: number, seed: number): void {
  s.each((px, py) => {
    const dx = (px - x) / across;
    const dy = (py - y) / down;
    const edge = dx * dx + dy * dy + (noise(px / 6, py / 6, seed) - 0.5) * 0.35;
    if (edge > 1) return null;
    if (edge > 0.88) return 'rockDeep';
    if (noise((px + py) / 5, (px - py) / 14, seed + 4) > 0.82) return 'rockDeep';
    const light = -dx * 0.5 - dy + (noise(px / 2.5, py / 2.5, seed + 2) - 0.5) * 0.6;
    return light > 0.4 ? 'rockLight' : light > -0.15 ? 'rockMid' : 'rockDark';
  });
}

/** An uneven patch lying flat on the ground. */
function patch(s: Sketch, tones: readonly [ColourName, ColourName, ColourName], seed: number, size = 1): void {
  const [across, down] = [s.width / 2, s.height / 2];
  s.each((x, y) => {
    const dx = (x - across) / (across * size);
    const dy = (y - down) / (down * size);
    if (dx * dx + dy * dy + (noise(x / 5, y / 3, seed) - 0.5) * 0.7 > 0.85) return null;
    const grain = noise(x / 2, y / 1.4, seed + 1);
    return grain > 0.66 ? tones[0] : grain > 0.3 ? tones[1] : tones[2];
  });
}

/** Loose soil thrown to the sides of something dug out. */
function spoil(s: Sketch, y: number, seed: number): void {
  for (const x of [6, s.width - 7]) {
    s.oval(x, y, 6, 3, 'earthDark');
    s.oval(x, y - 1, 5, 2, 'earth');
  }
  s.speckle(0, y - 4, s.width, 7, 'sandDark', 12, seed);
}

export const WILD_ART = {
  bush: {
    width: 0.64, height: 0.46, stands: 'on-floor',
    draw(s, isOpened) {
      for (const [x, y, r] of [[14, 30, 14], [50, 30, 14], [22, 17, 14], [42, 16, 15], [32, 32, 14]] as const) {
        clump(s, x, y, r, BUSH, x);
      }
      if (!isOpened) return;
      s.oval(32, 29, 11, 12, 'leafDeep');
      s.oval(32, 32, 8, 10, 'hole');
      s.line([25, 44], [30, 26], 'trunk', 2);
      s.line([40, 44], [35, 28], 'trunk', 2);
      s.line([36, 40], [47, 45], 'trunk');
    },
  },
  'fallen-log': {
    width: 0.84, height: 0.32, stands: 'on-floor',
    draw(s, isOpened) {
      const y = isOpened ? 1 : 6;
      if (isOpened) {
        s.shape([[6, 24], [78, 22], [82, 31], [2, 31]], 'earthDark');
        s.speckle(0, 20, 84, 12, 'earth', 35);
      }
      s.rect(9, y, 70, 20, 'trunk');
      for (let i = 0; i < 26; i++) {
        const [x, down] = [10 + (hash(i, 0, 5) % 60), hash(i, 1, 5) % 18];
        s.rect(x, y + 1 + down, 7, 1, down < 6 ? 'wood' : 'woodDeep');
      }
      s.rect(9, y + 18, 70, 2, 'ink');
      s.speckle(9, y, 70, 5, 'leaf', 48);
      s.oval(9, y + 10, 7, 10, 'ink');
      s.oval(9, y + 10, 6, 9, 'woodLight');
      s.oval(9, y + 10, 4, 6, 'wood');
      s.oval(9, y + 10, 2, 3, 'woodLight');
      s.line([56, y + 2], [64, 0], 'trunk', 3);
      if (!isOpened) blades(s, 20, 74, 9, ['leafDark', 'leaf'], 6);
    },
  },
  tracks: {
    width: 0.64, height: 0.17, stands: 'on-floor',
    draw(s, isOpened) {
      // Trodden ground, dug over once searched.
      patch(s, isOpened ? ['earth', 'earthDark', 'earthDark'] : ['sandWet', 'earth', 'earth'], 31);
      [[6, 13], [17, 9], [29, 12], [41, 6], [53, 8]].forEach(([x = 0, y = 0], i) => {
        const tone: ColourName = isOpened ? 'hole' : 'woodDeep';
        s.oval(x, y, 4, 2, tone);
        s.oval(x + 6, y + (i % 2), 2, 1, tone);
      });
    },
  },
  'disturbed-earth': {
    width: 0.54, height: 0.2, stands: 'on-floor',
    draw(s, isOpened) {
      patch(s, ['sandDark', 'earth', 'earthDark'], 21);
      if (!isOpened) {
        s.line([14, 8], [24, 13], 'earthDark');
        s.line([28, 6], [38, 12], 'earthDark');
        return;
      }
      s.oval(27, 10, 17, 6, 'earthDark');
      s.oval(27, 11, 14, 4, 'ink');
      spoil(s, 14, 22);
    },
  },
  undergrowth: {
    width: 0.84, height: 0.36, stands: 'on-floor',
    draw(s, isOpened) {
      for (let i = 0; i < 7; i++) {
        const x = 9 + i * 11;
        if (!isOpened || Math.abs(x - 42) > 13) clump(s, x, 25 - (i % 2) * 5, 11, FERN, 40 + i);
      }
      if (isOpened) {
        s.oval(42, 30, 13, 5, 'earthDark');
        s.speckle(28, 24, 28, 12, 'leafDeep', 30);
        blades(s, 24, 34, 18, ['weed', 'grassLight'], 8, -9);
        blades(s, 50, 60, 18, ['weed', 'grassLight'], 9, 9);
        return;
      }
      blades(s, 4, 80, 32, ['weed', 'grassLight', 'leaf'], 7);
    },
  },
  'tall-grass': {
    width: 0.74, height: 0.54, stands: 'on-floor',
    draw(s, isOpened) {
      const tones = ['strawDark', 'straw', 'grassLight', 'grassDark'] as const;
      if (!isOpened) {
        blades(s, 6, 70, 52, tones, 11);
        blades(s, 4, 72, 34, ['grassDark', 'strawDark', 'weed'], 12);
        return;
      }
      s.oval(37, 47, 17, 6, 'earth');
      s.speckle(18, 40, 38, 14, 'strawDark', 40);
      blades(s, 6, 24, 48, tones, 11, -5);
      blades(s, 50, 70, 48, tones, 12, 5);
      blades(s, 22, 32, 14, tones, 13, -12);
      blades(s, 44, 54, 14, tones, 14, 12);
    },
  },
  'stone-pile': {
    width: 0.56, height: 0.34, stands: 'on-floor',
    draw(s, isOpened) {
      if (isOpened) {
        s.oval(28, 26, 16, 7, 'earthDark');
        s.oval(28, 26, 12, 5, 'hole');
        const thrown = [[8, 15, 8], [48, 15, 8], [6, 25, 7], [50, 26, 7], [17, 30, 6], [40, 30, 6]] as const;
        for (const [x, y, r] of thrown) rock(s, x, y, r, r * 0.68, x + y);
        return;
      }
      for (const [x, y, r] of [[11, 26, 11], [44, 26, 11], [28, 27, 11], [19, 16, 10], [37, 16, 10], [28, 8, 9]] as const) {
        rock(s, x, y, r, r * 0.68, x + y);
      }
    },
  },
  ditch: {
    width: 0.84, height: 0.2, stands: 'on-floor',
    draw(s, isOpened) {
      patch(s, ['earth', 'earthDark', 'earthDark'], 51);
      s.oval(42, 11, 35, 5, 'hole');
      s.speckle(8, 12, 68, 5, 'earthDark', 45);
      if (isOpened) {
        s.shape([[24, 3], [58, 2], [62, 17], [20, 18]], 'earth');
        s.oval(42, 11, 14, 4, 'ink');
        s.speckle(18, 2, 46, 17, 'sandDark', 12);
        return;
      }
      blades(s, 8, 76, 17, ['grassDark', 'weed', 'grassLight'], 15);
    },
  },
  'hollow-tree': {
    width: 0.62, height: 1.75, stands: 'against-wall',
    // The top is lost among the leaves above.
    draw(s, isOpened) {
      s.each((x, y) => {
        const flare = y > 153 ? (y - 153) * 0.6 : 0;
        const across = x - 31 - Math.sin(y / 23) * 2;
        const half = 18 + flare;
        if (Math.abs(across) > half) return null;
        if (Math.abs(across) > half - 1.5) return 'ink';
        const bark = noise(x / 2.2, y / 13, 61);
        if (bark > 0.7) return 'woodDeep';
        return across < -6 ? (bark < 0.3 ? 'wood' : 'woodDark') : across > 9 ? 'woodDeep' : 'trunk';
      });
      s.line([14, 65], [0, 45], 'trunk', 5);
      s.line([46, 58], [61, 40], 'woodDeep', 5);
      s.oval(31, 113, 12, 20, 'woodLight');
      s.oval(32, 114, 10, 18, 'hole');
      s.speckle(0, 139, 62, 36, 'leafDark', 22);
      if (isOpened) {
        s.shape([[22, 123], [42, 123], [47, 147], [18, 147]], 'strawDark');
        s.speckle(16, 121, 32, 28, 'straw', 40);
        s.oval(32, 109, 8, 12, 'ink');
      } else {
        s.line([22, 97], [28, 127], 'leafDark', 2);
        s.line([40, 97], [36, 119], 'leaf', 2);
      }
    },
  },
  scarecrow: {
    width: 0.74, height: 1.16, stands: 'against-wall',
    draw(s, isOpened) {
      s.rect(35, 30, 4, 86, 'woodDark');
      s.rect(4, 38, 66, 4, 'woodDark');
      for (const x of [2, 66]) strawEnds(s, x, 40);
      s.shape([[12, 35], [62, 35], [62, 47], [50, 47], [52, 84], [22, 84], [24, 47], [12, 47]], 'clothBlueDark');
      s.shape([[14, 36], [36, 36], [36, 82], [24, 82], [25, 47], [14, 46]], 'clothBlue');
      s.rect(41, 58, 9, 9, 'clothRed');
      s.oval(37, 23, 11, 12, 'ink');
      s.oval(37, 23, 10, 11, 'plaster');
      s.rect(32, 21, 3, 3, 'ink');
      s.rect(40, 21, 3, 3, 'ink');
      s.line([33, 29], [41, 28], 'ink');
      s.shape([[28, 3], [46, 3], [48, 13], [26, 13]], 'woodDark');
      s.rect(21, 13, 32, 3, 'wood');
      if (isOpened) {
        s.shape([[31, 46], [43, 46], [46, 80], [28, 80]], 'hole');
        s.speckle(26, 60, 22, 26, 'straw', 45);
        s.shape([[22, 104], [54, 104], [60, 115], [16, 115]], 'strawDark');
        s.speckle(14, 100, 48, 16, 'straw', 45);
      }
    },
  },
  'fruit-tree': {
    width: 1, height: 1.36, stands: 'against-wall',
    draw(s, isOpened) {
      s.shape([[44, 70], [56, 70], [60, 135], [40, 135]], 'trunk');
      s.rect(53, 70, 4, 64, 'woodDeep');
      s.line([48, 80], [26, 52], 'trunk', 4);
      s.line([52, 78], [74, 50], 'trunk', 4);
      [[24, 52, 20], [76, 52, 20], [30, 30, 23], [70, 30, 23], [50, 20, 20], [50, 50, 24]].forEach(
        ([x = 0, y = 0, r = 0], i) => clump(s, x, y, r, BUSH, 70 + i),
      );
      for (let i = 0; i < 26; i++) {
        const [x, y] = [12 + (hash(i, 0, 76) % 76), 14 + (hash(i, 1, 76) % 50)];
        // The low branches have been picked, and what was on them has dropped.
        if (isOpened && (y > 32 || i % 2 === 0)) continue;
        s.oval(x, y, 2.6, 2.6, 'fruit');
        s.dot(x - 1, y - 1, 'line');
      }
      if (!isOpened) return;
      s.line([26, 52], [14, 72], 'trunk', 2);
      for (const x of [22, 34, 68, 80]) s.oval(x, 132, 2.6, 2, 'clothRedDark');
      s.speckle(8, 126, 84, 10, 'leaf', 40);
    },
  },
  driftwood: {
    width: 0.74, height: 0.28, stands: 'on-floor',
    draw(s, isOpened) {
      const y = isOpened ? 6 : 12;
      if (isOpened) s.oval(38, 24, 28, 3, 'sandWet');
      s.line([4, y + 10], [70, y], 'plasterDark', 7);
      s.line([4, y + 10], [70, y], 'plaster', 3);
      s.line([5, y + 16], [70, y + 6], 'woodDark');
      s.line([40, y + 4], [58, y - 8], 'plasterDark', 3);
      s.line([24, y + 6], [16, y - 5], 'plasterDark', 3);
      s.speckle(0, 0, 74, 28, 'wood', 9);
    },
  },
  'rock-pool': {
    width: 0.72, height: 0.22, stands: 'on-floor',
    draw(s, isOpened) {
      rock(s, 36, 11, 36, 11, 81);
      s.oval(36, 11, 26, 6, 'rockDeep');
      s.oval(36, 12, 25, 5, isOpened ? 'earth' : 'water');
      if (isOpened) {
        s.oval(38, 13, 14, 3, 'water');
        for (const [x, y] of [[18, 12], [54, 10]] as const) rock(s, x, y, 5, 3, x);
        return;
      }
      s.rect(24, 10, 12, 1, 'foam0');
      s.rect(40, 14, 9, 1, 'foam0');
      s.oval(50, 11, 2, 1, 'clothRed');
    },
  },
  seaweed: {
    width: 0.6, height: 0.17, stands: 'on-floor',
    draw(s, isOpened) {
      for (let i = 0; i < 18; i++) {
        const x = 6 + (hash(i, 0, 91) % 46);
        if (isOpened && Math.abs(x - 28) < 11) continue;
        const y = 4 + (hash(i, 1, 91) % 9);
        const tone: ColourName = i % 3 === 0 ? 'weed' : i % 3 === 1 ? 'weedDark' : 'leafDark';
        s.line([x - 5, y + 2], [x + 5, y], tone, 2);
        s.dot(x + 3, y, 'strawDark');
      }
      if (isOpened) s.oval(29, 9, 10, 4, 'sandWet');
    },
  },
  boulder: {
    width: 0.62, height: 0.48, stands: 'on-floor',
    draw(s, isOpened) {
      rock(s, 31, 27, 31, 26, 101);
      s.speckle(4, 8, 54, 14, 'weed', 16);
      if (isOpened) {
        s.shape([[12, 40], [48, 40], [56, 47], [6, 47]], 'earthDark');
        s.oval(31, 44, 13, 3, 'hole');
        s.speckle(4, 39, 54, 9, 'earth', 25);
      } else {
        blades(s, 2, 60, 11, ['weed', 'grassDark'], 16);
      }
    },
  },
  burrow: {
    width: 0.52, height: 0.32, stands: 'on-floor',
    draw(s, isOpened) {
      s.each((x, y) => {
        const dx = (x - 26) / 26;
        const crest = 30 * (1 - Math.sqrt(Math.max(0, 1 - dx * dx)));
        if (y < crest) return null;
        return noise(x / 3, y / 2, 111) > 0.62 ? 'hillLight' : y < 14 ? 'hill' : 'earth';
      });
      const [across, down] = isOpened ? [15, 10] : [10, 7];
      s.oval(26, 22, across + 2, down + 1, 'earthDark');
      s.oval(26, 22, across, down, 'hole');
      if (isOpened) spoil(s, 28, 112);
      else blades(s, 12, 22, 18, ['grassDark', 'weed'], 17);
    },
  },
} satisfies Partial<Record<ThingKind, ThingArt>>;

/** Straw sticking out of a sleeve. */
function strawEnds(s: Sketch, x: number, y: number): void {
  for (let i = 0; i < 6; i++) s.line([x + 3, y], [x + i, y + 10 + (i % 3) * 2], i % 2 ? 'straw' : 'strawDark');
}
