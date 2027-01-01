import type { RoomKind, ThingKind } from '../sim/index.ts';
import type { ColourName } from './palette.ts';
import { DARK_WOOD, ENAMEL, METAL, Sketch, WOOD, type Tones } from './sketch.ts';
import type { Sprite } from './sprites.ts';
import { WILD_ART } from './wildArt.ts';

/** Original art for everything that can be searched, as it is and as it looks once opened. */

export interface ThingArt {
  /** Real size. A room is 2.3 across and 1.25 high, and a person's eyes are at 0.8. */
  width: number;
  height: number;
  /** From the floor to its bottom edge. */
  above?: number;
  /**
   * Low things stand out on the floor. Tall ones would hide what is behind them, so they stand
   * against a wall, or at the back outdoors.
   */
  stands: 'against-wall' | 'on-floor';
  /** How far it sticks out from the wall it is on, and the colour of its side. */
  depth?: number;
  side?: ColourName;
  draw: (sketch: Sketch, isOpened: boolean, room: RoomKind) => void;
}

/** Pixels of art for each unit of real size. */
const DETAIL = 100;

const knob = (s: Sketch, x: number, y: number) => s.rect(x, y, 3, 2, 'brass');

/** A drawer front, or the drawer hanging open with its things pushed about. */
function drawer(s: Sketch, x: number, y: number, width: number, height: number, tones: Tones, pulled: number): void {
  if (pulled === 0) {
    s.box(x, y, width, height, tones);
    knob(s, x + (width >> 1) - 1, y + (height >> 1) - 1);
    return;
  }
  s.rect(x, y, width, height, 'hole');
  s.shape([[x + 2, y + 2], [x + width - 2, y + 2], [x + width + 1, y + pulled], [x - 1, y + pulled]], 'woodDeep');
  s.line([x + 5, y + 4], [x + width - 9, y + 4], 'paper', 2);
  s.box(x - 1, y + pulled, width + 2, height - 1, tones);
  knob(s, x + (width >> 1) - 1, y + pulled + (height >> 1) - 1);
}

/** The flat top of something seen from slightly above. */
function top(s: Sketch, width: number, depth: number, y: number, tones: Tones, inset = 5): void {
  s.shape([[inset, y], [width - inset, y], [width, y + depth], [0, y + depth]], tones.light);
  s.line([inset, y], [width - inset, y], tones.main);
  s.rect(0, y + depth, width, 1, 'ink');
}

function sheetOfPaper(s: Sketch, x: number, y: number, isUpright = false): void {
  const [width, height] = isUpright ? [9, 11] : [13, 6];
  s.rect(x, y, width, height, 'paper');
  s.rect(x, y + height, width, 1, 'sheetDark');
  for (let row = 2; row < height - 1; row += 2) s.rect(x + 2, y + row, width - 5, 1, 'metal');
}

const BOOKS: readonly ColourName[] = ['clothRed', 'clothBlue', 'mintDark', 'brass', 'woodDark', 'sheetDark'];
/** Rooms where shelves are for reading rather than for goods. */
const HAS_BOOKS: ReadonlySet<RoomKind> = new Set(['living-room', 'bedroom', 'office', 'waiting-room']);
const JARS: readonly ColourName[] = ['brass', 'clothRed', 'mint', 'metalLight', 'straw'];

/** Stacked tins, boxes and bottles on a board. */
function goods(s: Sketch, x: number, floor: number, width: number, seed: number): void {
  let at = x;
  for (let i = seed; ; i++) {
    const [across, tall] = GOODS[i % GOODS.length] as readonly [number, number];
    if (at + across > x + width) return;
    const colour = JARS[(i * 2 + seed) % JARS.length] as ColourName;
    s.rect(at, floor - tall, across, tall, 'ink');
    if (across === 7) {
      for (let y = floor - tall; y < floor; y += 6) {
        s.rect(at, y, 6, 5, colour);
        s.rect(at, y, 6, 1, 'metalLight');
        s.rect(at + 1, y + 2, 4, 1, 'sheet');
      }
    } else if (across === 5) {
      s.rect(at, floor - tall + 5, 4, tall - 5, colour);
      s.rect(at + 1, floor - tall, 2, 5, 'sheet');
    } else {
      s.rect(at, floor - tall, across - 1, tall, 'woodLight');
      s.rect(at, floor - tall, across - 1, 2, 'straw');
      s.rect(at + 4, floor - tall + 4, across - 9, 4, 'paper');
    }
    at += across + 1;
  }
}
/** Width and height of tins, bottles and boxes. */
const GOODS = [[7, 12], [7, 6], [5, 14], [5, 14], [15, 11], [7, 12], [7, 12], [5, 14]] as const;

/** Things in a row on a board, or the few left lying after someone went through them. */
function row(s: Sketch, x: number, floor: number, width: number, colours: readonly ColourName[], isOpened: boolean, seed: number): void {
  let at = x;
  for (let i = 0; at < x + width - 5; i++) {
    const thick = 4 + ((seed + i * 3) % 4);
    const tall = 11 + ((seed * 5 + i * 7) % 5);
    const colour = colours[(seed + i) % colours.length] as ColourName;
    const isGone = isOpened && (seed + i) % 3 !== 0;
    if (!isGone && isOpened) s.rect(at, floor - 5, 12, 5, colour);
    else if (!isGone) {
      s.rect(at, floor - tall, thick, tall, colour);
      s.rect(at, floor - tall, 1, tall, 'line');
      s.rect(at + thick, floor - tall, 1, tall, 'ink');
    }
    at += isOpened ? 13 : thick + 1;
  }
}

const INDOORS = {
  window: {
    width: 0.52, height: 0.5, above: 0.44, stands: 'against-wall',
    draw(s, isOpened) {
      s.box(0, 0, 52, 50, WOOD);
      s.rect(4, 4, 44, 40, 'glass');
      s.shape([[4, 30], [18, 22], [30, 28], [48, 20], [48, 44], [4, 44]], 'leaf');
      s.shape([[4, 36], [24, 32], [48, 36], [48, 44], [4, 44]], 'leafDark');
      if (isOpened) {
        s.rect(4, 22, 44, 3, 'woodDark');
        s.rect(4, 4, 44, 3, 'woodDark');
        s.rect(25, 4, 2, 18, 'woodLight');
        s.rect(4, 25, 44, 19, 'skyLow');
        s.shape([[4, 38], [24, 34], [48, 38], [48, 44], [4, 44]], 'leafDark');
      } else {
        s.rect(25, 4, 3, 40, 'woodLight');
        s.rect(4, 23, 44, 3, 'woodLight');
        s.line([8, 18], [18, 8], 'sheet');
        s.line([32, 18], [42, 8], 'sheet');
      }
      s.rect(0, 45, 52, 5, 'woodLight');
      s.rect(0, 49, 52, 1, 'ink');
    },
  },
  'back-door': {
    width: 0.42, height: 0.98, stands: 'against-wall',
    draw(s, isOpened) {
      s.box(0, 0, 42, 98, DARK_WOOD);
      if (isOpened) {
        s.rect(4, 4, 34, 94, 'skyLow');
        s.rect(4, 48, 34, 50, 'grassDark');
        s.speckle(4, 48, 34, 50, 'grassLight', 14);
        s.shape([[4, 4], [14, 10], [14, 97], [4, 97]], 'mintDark');
        s.rect(11, 52, 2, 3, 'brass');
        return;
      }
      s.box(4, 4, 34, 94, { light: 'mint', main: 'mintDark', dark: 'leafDeep' });
      s.box(9, 10, 24, 26, { light: 'metal', main: 'glass', dark: 'metalDark' });
      s.rect(20, 11, 2, 24, 'mint');
      s.box(9, 44, 24, 20, { light: 'leafDeep', main: 'mintDark', dark: 'mint' });
      s.box(9, 70, 24, 20, { light: 'leafDeep', main: 'mintDark', dark: 'mint' });
      s.rect(33, 50, 3, 6, 'brass');
    },
  },
  papers: {
    width: 0.44, height: 0.15, stands: 'on-floor',
    draw(s, isOpened) {
      if (!isOpened) {
        s.rect(9, 4, 26, 10, 'sheetDark');
        s.rect(8, 2, 26, 10, 'paper');
        for (let y = 4; y < 11; y += 2) s.rect(11, y, 18, 1, 'metal');
        s.rect(4, 7, 12, 6, 'clothBlue');
        return;
      }
      for (const [x, y] of [[0, 5], [11, 0], [16, 8], [30, 3], [29, 9]] as const) sheetOfPaper(s, x, y);
    },
  },
  cupboard: {
    width: 0.62, height: 0.46, above: 0.52, stands: 'against-wall', depth: 0.2, side: 'woodDark',
    draw(s, isOpened) {
      s.box(0, 0, 62, 46, WOOD);
      if (isOpened) {
        s.rect(4, 4, 54, 38, 'hole');
        s.rect(4, 22, 54, 2, 'wood');
        row(s, 12, 22, 40, JARS, true, 1);
        row(s, 12, 42, 40, JARS, true, 3);
        s.box(1, 3, 9, 42, WOOD);
        s.box(52, 3, 9, 42, WOOD);
        return;
      }
      s.box(3, 3, 28, 40, WOOD);
      s.box(31, 3, 28, 40, WOOD);
      s.box(8, 8, 18, 30, { light: 'woodDark', main: 'wood', dark: 'woodLight' });
      s.box(36, 8, 18, 30, { light: 'woodDark', main: 'wood', dark: 'woodLight' });
      knob(s, 27, 24);
      knob(s, 32, 24);
    },
  },
  shelf: {
    width: 0.62, height: 1, stands: 'against-wall', depth: 0.16, side: 'woodDark',
    draw(s, isOpened, room) {
      s.box(0, 0, 62, 100, WOOD);
      s.rect(4, 4, 54, 92, 'woodDeep');
      [26, 50, 74, 96].forEach((floor, i) => {
        if (isOpened) row(s, 5, floor, 52, HAS_BOOKS.has(room) ? BOOKS : JARS, true, i * 2 + 1);
        else if (HAS_BOOKS.has(room) && i !== 2) row(s, 5, floor, 52, BOOKS, false, i * 2 + 1);
        else goods(s, 6, floor, 50, i);
        // One board of a searched shelf has been pulled down at one end.
        if (isOpened && i === 1) {
          s.line([5, floor - 12], [56, floor + 14], 'ink', 6);
          s.line([5, floor - 12], [56, floor + 13], 'woodLight', 3);
          return;
        }
        s.rect(4, floor, 54, 3, 'woodLight');
        s.rect(4, floor + 3, 54, 1, 'ink');
      });
    },
  },
  fridge: {
    width: 0.44, height: 0.88, stands: 'against-wall', depth: 0.28, side: 'sheetDark',
    draw(s, isOpened) {
      s.box(0, 0, 44, 88, ENAMEL);
      if (!isOpened) {
        s.rect(1, 28, 42, 2, 'metalDark');
        s.rect(36, 10, 3, 13, 'metal');
        s.rect(36, 35, 3, 20, 'metal');
        s.rect(8, 8, 9, 7, 'clothRed');
        s.rect(20, 11, 7, 8, 'brass');
        s.rect(1, 82, 42, 5, 'metalDark');
        return;
      }
      s.box(4, 4, 32, 80, { light: 'tile', main: 'tileLight', dark: 'tileDark' });
      for (const y of [24, 42, 60]) s.rect(5, y, 30, 2, 'tileDark');
      s.rect(9, 17, 6, 7, 'mint');
      s.rect(20, 54, 10, 6, 'clothRed');
      s.shape([[36, 2], [43, 0], [43, 87], [36, 84]], 'metalLight');
      s.rect(36, 2, 1, 82, 'ink');
      for (const y of [30, 54]) s.rect(38, y, 5, 2, 'metal');
    },
  },
  drawers: {
    width: 0.52, height: 0.46, stands: 'on-floor',
    draw(s, isOpened) {
      top(s, 52, 7, 0, WOOD);
      s.box(0, 7, 52, 39, WOOD);
      drawer(s, 4, 10, 44, 11, WOOD, isOpened ? 6 : 0);
      drawer(s, 4, 33, 44, 10, WOOD, 0);
      drawer(s, 4, 22, 44, 11, WOOD, isOpened ? 7 : 0);
      if (!isOpened) return;
      // What was in them hangs out and lies in front.
      s.shape([[30, 15], [46, 17], [49, 40], [38, 44], [36, 24]], 'paper');
      s.shape([[2, 45], [9, 33], [17, 38], [26, 34], [30, 45]], 'clothBlue');
    },
  },
  sink: {
    width: 0.56, height: 0.48, stands: 'on-floor',
    draw(s, isOpened) {
      top(s, 56, 10, 6, ENAMEL);
      s.oval(28, 11, 15, 3, 'metalDark');
      s.oval(28, 12, 12, 2, 'tileDark');
      s.rect(27, 0, 3, 9, 'metal');
      s.rect(27, 0, 9, 2, 'metalLight');
      s.rect(34, 1, 2, 4, 'metal');
      s.box(0, 16, 56, 32, ENAMEL);
      if (isOpened) {
        s.rect(5, 20, 46, 25, 'hole');
        s.rect(26, 20, 4, 14, 'metal');
        s.rect(26, 32, 12, 4, 'metal');
        s.rect(12, 37, 7, 8, 'clothBlue');
        s.box(1, 19, 6, 27, ENAMEL);
        s.box(49, 19, 6, 27, ENAMEL);
        return;
      }
      s.box(4, 20, 24, 25, ENAMEL);
      s.box(28, 20, 24, 25, ENAMEL);
      s.rect(24, 30, 2, 6, 'metalDark');
      s.rect(30, 30, 2, 6, 'metalDark');
    },
  },
  table: {
    width: 0.68, height: 0.42, stands: 'on-floor',
    draw(s, isOpened) {
      s.rect(5, 20, 5, 22, 'woodDark');
      s.rect(58, 20, 5, 22, 'woodDark');
      s.rect(13, 20, 3, 16, 'woodDeep');
      s.rect(52, 20, 3, 16, 'woodDeep');
      s.shape([[8, 6], [60, 6], [68, 18], [0, 18]], 'woodLight');
      s.line([6, 9], [62, 9], 'wood');
      s.line([3, 14], [65, 14], 'wood');
      s.rect(0, 18, 68, 4, 'wood');
      s.rect(0, 22, 68, 1, 'ink');
      if (isOpened) {
        s.oval(16, 13, 6, 2, 'sheet');
        s.shape([[38, 11], [44, 8], [48, 11], [42, 14]], 'sheetDark');
        s.rect(26, 20, 18, 9, 'wood');
        s.rect(26, 19, 18, 2, 'hole');
        for (const [x, y] of [[8, 34], [22, 36], [40, 32], [52, 35]] as const) sheetOfPaper(s, x, y);
        return;
      }
      s.oval(18, 12, 9, 3, 'sheetDark');
      s.oval(18, 11, 8, 2, 'sheet');
      s.rect(40, 1, 6, 11, 'clothBlue');
      s.rect(40, 1, 2, 11, 'glass');
      s.rect(42, 0, 2, 2, 'clothBlueDark');
    },
  },
  bed: {
    width: 0.74, height: 0.5, stands: 'on-floor',
    draw(s, isOpened) {
      s.box(6, 0, 62, 20, DARK_WOOD);
      s.shape([[9, 12], [65, 12], [73, 36], [1, 36]], 'sheet');
      s.oval(23, 14, 11, 4, 'sheetDark');
      s.oval(23, 13, 10, 3, 'sheet');
      s.oval(51, 14, 11, 4, 'sheetDark');
      s.oval(51, 13, 10, 3, 'sheet');
      if (isOpened) {
        // Stripped down to the ticking.
        s.shape([[9, 12], [65, 12], [73, 36], [1, 36]], 'straw');
        for (let i = 1; i < 6; i++) s.line([9 + i * 9, 12], [1 + i * 12, 36], 'clothRedDark', 2);
      } else {
        s.shape([[6, 20], [68, 20], [73, 36], [1, 36]], 'clothBlue');
        s.shape([[6, 19], [68, 19], [69, 23], [5, 23]], 'sheetDark');
        s.line([4, 28], [70, 28], 'clothBlueDark');
      }
      s.box(0, 35, 74, 11, DARK_WOOD);
      s.rect(3, 46, 5, 4, 'woodDeep');
      s.rect(66, 46, 5, 4, 'woodDeep');
      if (!isOpened) return;
      s.shape([[40, 26], [62, 20], [73, 34], [70, 49], [46, 49], [50, 38]], 'clothBlueDark');
      s.shape([[44, 28], [60, 23], [68, 34], [56, 46], [54, 34]], 'clothBlue');
    },
  },
  wardrobe: {
    width: 0.6, height: 1.04, stands: 'against-wall', depth: 0.28, side: 'woodDeep',
    draw(s, isOpened) {
      s.box(0, 0, 60, 104, DARK_WOOD);
      s.rect(1, 1, 58, 5, 'wood');
      if (isOpened) {
        s.rect(5, 8, 50, 90, 'hole');
        s.rect(5, 15, 50, 2, 'metal');
        s.shape([[16, 17], [24, 17], [27, 56], [14, 56]], 'clothRed');
        s.shape([[29, 17], [36, 17], [38, 48], [27, 48]], 'mintDark');
        s.oval(30, 92, 12, 5, 'clothBlue');
        s.shape([[0, 7], [9, 11], [9, 94], [0, 99]], 'woodDark');
        s.shape([[59, 7], [50, 11], [50, 94], [59, 99]], 'woodDark');
        s.rect(9, 11, 1, 84, 'wood');
        s.rect(50, 11, 1, 84, 'wood');
        return;
      }
      s.box(4, 8, 26, 90, DARK_WOOD);
      s.box(30, 8, 26, 90, DARK_WOOD);
      for (const x of [8, 34]) {
        s.box(x, 13, 18, 36, { light: 'woodDeep', main: 'woodDark', dark: 'wood' });
        s.box(x, 55, 18, 36, { light: 'woodDeep', main: 'woodDark', dark: 'wood' });
      }
      s.rect(26, 50, 2, 7, 'brass');
      s.rect(32, 50, 2, 7, 'brass');
    },
  },
  sofa: {
    width: 0.78, height: 0.44, stands: 'on-floor',
    draw(s, isOpened) {
      const cloth: Tones = { light: 'fruit', main: 'clothRed', dark: 'clothRedDark' };
      s.box(6, 0, 66, 28, cloth);
      s.rect(38, 2, 1, 22, 'clothRedDark');
      s.box(0, 11, 13, 30, cloth);
      s.box(65, 11, 13, 30, cloth);
      if (isOpened) {
        s.rect(13, 23, 52, 8, 'woodDeep');
        s.rect(20, 26, 9, 2, 'metal');
        s.shape([[14, 12], [36, 6], [40, 17], [17, 24]], 'fruit');
        s.line([17, 23], [40, 17], 'clothRedDark');
        s.shape([[42, 24], [64, 20], [64, 31], [42, 31]], 'clothRed');
      } else {
        s.box(13, 21, 26, 10, cloth);
        s.box(39, 21, 26, 10, cloth);
        s.box(48, 8, 14, 13, { light: 'straw', main: 'brass', dark: 'strawDark' });
      }
      s.box(2, 31, 74, 9, cloth);
      s.rect(5, 40, 5, 4, 'woodDeep');
      s.rect(68, 40, 5, 4, 'woodDeep');
    },
  },
  cabinet: {
    width: 0.54, height: 0.96, stands: 'against-wall', depth: 0.2, side: 'metalDark',
    draw(s, isOpened) {
      s.box(0, 0, 54, 96, METAL);
      s.rect(4, 5, 46, 50, isOpened ? 'hole' : 'tileDark');
      for (const [i, floor] of [21, 38, 54].entries()) {
        row(s, 7, floor, 40, ['sheet', 'mint', 'brass', 'clothRed', 'metalLight'], isOpened, i + 2);
        s.rect(4, floor, 46, 1, 'metalLight');
      }
      s.box(4, 60, 46, 31, METAL);
      if (isOpened) {
        s.shape([[0, 2], [8, 6], [8, 54], [0, 58]], 'glass');
        s.shape([[53, 2], [46, 6], [46, 54], [53, 58]], 'glass');
        s.rect(8, 6, 1, 49, 'metalLight');
        s.rect(46, 6, 1, 49, 'metalLight');
        s.rect(8, 63, 38, 25, 'hole');
        s.rect(12, 80, 12, 8, 'sheet');
        s.box(4, 63, 8, 26, METAL);
        s.box(42, 63, 8, 26, METAL);
        return;
      }
      s.rect(26, 5, 2, 50, 'metalLight');
      s.line([8, 26], [20, 9], 'sheet');
      s.line([32, 26], [44, 9], 'sheet');
      s.rect(26, 61, 1, 29, 'ink');
      s.rect(22, 73, 2, 5, 'sheet');
      s.rect(30, 73, 2, 5, 'sheet');
    },
  },
  desk: {
    width: 0.7, height: 0.46, stands: 'on-floor',
    draw(s, isOpened) {
      top(s, 70, 11, 5, DARK_WOOD, 7);
      s.box(0, 16, 70, 30, DARK_WOOD);
      s.rect(24, 21, 22, 25, 'hole');
      for (const [x, isLeft] of [[3, true], [46, false]] as const) {
        drawer(s, x, 32, 21, 12, DARK_WOOD, 0);
        drawer(s, x, 20, 21, 11, DARK_WOOD, isOpened && isLeft ? 7 : 0);
      }
      s.rect(52, 0, 9, 3, 'mintDark');
      s.rect(56, 3, 2, 7, 'brass');
      s.rect(53, 10, 8, 2, 'brass');
      if (isOpened) {
        sheetOfPaper(s, 14, 7);
        sheetOfPaper(s, 29, 9);
        for (const [x, y] of [[24, 39], [2, 38], [14, 34], [36, 35], [50, 39], [58, 33]] as const) sheetOfPaper(s, x, y);
        s.rect(46, 20, 21, 11, 'hole');
      } else {
        s.rect(20, 9, 16, 5, 'clothBlue');
        s.rect(20, 8, 16, 2, 'paper');
      }
    },
  },
  counter: {
    width: 0.78, height: 0.54, stands: 'on-floor',
    draw(s, isOpened) {
      top(s, 78, 10, 10, ENAMEL, 4);
      s.box(0, 20, 78, 34, { light: 'woodLight', main: 'plasterDark', dark: 'wood' });
      s.rect(1, 21, 76, 4, 'clothRed');
      for (let x = 14; x < 74; x += 16) s.rect(x, 27, 1, 24, 'wood');
      // The till.
      s.box(48, 0, 20, 14, METAL);
      s.rect(51, 2, 14, 4, 'leafDeep');
      s.rect(52, 3, 5, 1, 'mint');
      for (let x = 51; x < 65; x += 4) s.rect(x, 9, 2, 2, 'sheet');
      if (isOpened) {
        s.box(45, 13, 25, 8, METAL);
        s.rect(47, 14, 21, 3, 'hole');
        s.rect(4, 28, 24, 22, 'hole');
        s.rect(8, 42, 9, 8, 'sheetDark');
        s.shape([[28, 28], [36, 31], [36, 52], [28, 49]], 'wood');
        for (const [x, y] of [[34, 45], [46, 40], [58, 47]] as const) sheetOfPaper(s, x, y);
        return;
      }
      s.oval(18, 14, 5, 2, 'brass');
      s.rect(16, 11, 5, 2, 'brass');
      s.box(28, 9, 11, 7, { light: 'paper', main: 'paper', dark: 'sheetDark' });
    },
  },
  crate: {
    width: 0.46, height: 0.42, stands: 'on-floor',
    draw(s, isOpened) {
      if (isOpened) {
        s.shape([[4, 9], [42, 9], [46, 16], [0, 16]], 'hole');
        s.line([4, 9], [42, 9], 'woodLight');
        s.speckle(6, 11, 34, 5, 'straw', 45);
        s.shape([[10, 0], [44, 3], [45, 9], [9, 6]], 'wood');
        s.line([10, 0], [44, 3], 'woodLight');
      } else {
        top(s, 46, 11, 4, WOOD, 4);
        s.line([3, 10], [43, 10], 'wood');
      }
      s.box(0, 15, 46, 27, WOOD);
      for (const y of [23, 32]) s.rect(1, y, 44, 1, 'woodDeep');
      s.line([6, 39], [38, 18], 'woodLight', 3);
      s.box(1, 16, 6, 25, WOOD);
      s.box(39, 16, 6, 25, WOOD);
    },
  },
  sacks: {
    width: 0.52, height: 0.38, stands: 'on-floor',
    draw(s, isOpened) {
      const sack = (x: number, y: number, tone: ColourName) => {
        s.oval(x, y, 13, 12, 'ink');
        s.oval(x, y, 12, 11, tone);
        s.oval(x - 3, y - 3, 6, 5, 'plaster');
        s.speckle(x - 12, y - 11, 24, 22, 'wood', 14);
      };
      sack(38, 25, 'plasterDark');
      sack(14, 25, 'plasterDark');
      if (isOpened) {
        s.oval(14, 15, 8, 3, 'hole');
        s.shape([[20, 28], [30, 24], [38, 37], [16, 37]], 'straw');
        s.speckle(16, 24, 24, 14, 'strawDark', 40);
        return;
      }
      sack(26, 14, 'plasterDark');
      s.rect(22, 2, 8, 4, 'plasterDark');
      s.rect(21, 5, 10, 2, 'clothRed');
    },
  },
  toolbox: {
    width: 0.42, height: 0.28, stands: 'on-floor',
    draw(s, isOpened) {
      const paint: Tones = { light: 'fruit', main: 'clothRed', dark: 'clothRedDark' };
      if (isOpened) {
        s.shape([[3, 0], [39, 0], [41, 9], [1, 9]], 'clothRedDark');
        s.rect(2, 9, 38, 5, 'hole');
        s.line([8, 12], [18, 4], 'metalLight', 2);
        s.line([24, 11], [34, 7], 'brass', 2);
      } else {
        s.rect(13, 1, 16, 2, 'metalDark');
        s.rect(12, 2, 2, 7, 'metalDark');
        s.rect(28, 2, 2, 7, 'metalDark');
        s.shape([[4, 7], [38, 7], [42, 13], [0, 13]], 'fruit');
      }
      s.box(0, 13, 42, 15, paint);
      s.rect(8, 15, 5, 4, 'metalLight');
      s.rect(29, 15, 5, 4, 'metalLight');
    },
  },
  workbench: {
    width: 0.78, height: 0.52, stands: 'on-floor',
    draw(s, isOpened) {
      s.rect(5, 24, 7, 28, 'woodDark');
      s.rect(66, 24, 7, 28, 'woodDark');
      s.box(5, 40, 68, 5, WOOD);
      s.shape([[7, 10], [71, 10], [78, 21], [0, 21]], 'woodLight');
      s.speckle(0, 10, 78, 11, 'woodDark', 9);
      s.box(0, 20, 78, 7, WOOD);
      // The vice.
      s.box(56, 4, 13, 9, METAL);
      s.rect(60, 13, 5, 7, 'metalDark');
      s.rect(53, 8, 19, 2, 'metalLight');
      if (isOpened) {
        s.line([10, 17], [24, 13], 'metal', 2);
        s.rect(34, 14, 10, 3, 'clothBlue');
        s.rect(26, 26, 26, 8, 'wood');
        s.rect(27, 24, 24, 3, 'hole');
        s.box(16, 32, 18, 8, METAL);
        s.rect(18, 32, 14, 2, 'hole');
        return;
      }
      s.rect(12, 8, 3, 9, 'woodDark');
      s.rect(8, 6, 11, 4, 'metalDark');
      s.line([26, 17], [44, 13], 'metalLight', 2);
      s.box(16, 30, 18, 10, METAL);
      s.box(40, 32, 20, 8, DARK_WOOD);
    },
  },
  curtain: {
    width: 0.7, height: 1.08, stands: 'against-wall', depth: 0.1,
    draw(s, isOpened) {
      const folds = (from: number, to: number) => {
        for (let x = from; x < to; x++) {
          const fold = (x - from) % 9;
          const colour = fold < 2 ? 'mintDark' : fold < 4 ? 'sheet' : 'mint';
          s.rect(x, 5, 1, 95 + (fold < 4 ? 2 : 0), colour);
        }
      };
      s.rect(0, 1, 70, 3, 'metalLight');
      s.rect(0, 4, 70, 1, 'metalDark');
      if (!isOpened) return folds(0, 70);
      s.rect(14, 5, 56, 90, 'tileDark');
      s.box(30, 58, 28, 4, METAL);
      s.rect(43, 62, 2, 32, 'metal');
      s.rect(34, 50, 6, 8, 'sheet');
      s.oval(44, 95, 9, 2, 'metalDark');
      folds(0, 17);
      folds(61, 70);
    },
  },
} satisfies Partial<Record<ThingKind, ThingArt>>;

export const THING_ART: Readonly<Record<ThingKind, ThingArt>> = { ...INDOORS, ...WILD_ART };

const painted = new Map<string, Sprite>();

/** The picture of a thing. Painted the first time it is needed. */
export function pictureOf(kind: ThingKind, isOpened: boolean, room: RoomKind): Sprite {
  const key = `${kind}/${isOpened}/${room}`;
  const known = painted.get(key);
  if (known) return known;
  const { width, height, draw } = THING_ART[kind];
  const sketch = new Sketch(Math.round(width * DETAIL), Math.round(height * DETAIL));
  draw(sketch, isOpened, room);
  painted.set(key, sketch);
  return sketch;
}

