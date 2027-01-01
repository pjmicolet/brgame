import { METAL, Sketch } from '../sketch.ts';

/** What only a hospital has and can be searched, as it is and once it has been. */

type Corner = readonly [x: number, y: number];

export interface Piece {
  name: string;
  /** Real size, as in `thingArt.ts`. */
  width: number;
  height: number;
  isTall?: boolean;
  /** Pieces that can't be searched are never opened, so they have no use for `isOpened`. */
  draw: (s: Sketch, isOpened: boolean) => void;
}

export const wheel = (s: Sketch, x: number, y: number, size: number) => {
  s.oval(x, y, size, size, 'ink');
  s.oval(x, y, size - 2, size - 2, 'metalDark');
  s.oval(x, y, Math.max(1, size - 4), Math.max(1, size - 4), 'metalLight');
};

/** A mattress with nothing left on it, in its striped ticking. */
function ticking(s: Sketch, corners: Parameters<Sketch['shape']>[0]): void {
  s.shape(corners, 'straw');
  const [farLeft, farRight, nearRight, nearLeft] = corners as [Corner, Corner, Corner, Corner];
  const between = ([x0, y0]: Corner, [x1, y1]: Corner, part: number): Corner => [x0 + (x1 - x0) * part, y0 + (y1 - y0) * part];
  for (const part of [0.15, 0.38, 0.62, 0.85]) s.line(between(farLeft, farRight, part), between(nearLeft, nearRight, part), 'clothRedDark', 2);
  s.line(farLeft, farRight, 'strawDark');
}

/** Sheets of paper that have been thrown on the floor. */
function litter(s: Sketch, spots: readonly Corner[]): void {
  for (const [x, y] of spots) {
    s.rect(x, y, 13, 7, 'paper');
    s.rect(x, y + 7, 13, 1, 'ink');
    s.rect(x + 2, y + 2, 8, 1, 'metal');
  }
}

export const SEARCHABLE: Readonly<Record<string, Piece>> = {
  'hospital-bed': {
    name: 'Bed', width: 0.8, height: 0.62,
    draw(s, isOpened) {
      // The head end is away from the viewer.
      s.box(12, 0, 56, 22, METAL);
      for (let x = 18; x < 64; x += 8) s.rect(x, 3, 2, 17, 'metalDark');
      const frame = () => {
        s.box(2, 38, 76, 12, METAL);
        s.rect(32, 40, 16, 8, 'paper');
        for (const x of [6, 70]) {
          s.rect(x, 50, 3, 7, 'metalDark');
          wheel(s, x + 1, 58, 3);
        }
      };
      if (isOpened) {
        // Stripped, with the blanket dragged off over the foot of it.
        ticking(s, [[14, 16], [66, 16], [76, 40], [4, 40]]);
        frame();
        s.shape([[46, 27], [68, 22], [79, 40], [80, 61], [52, 61], [58, 46]], 'mintDark');
        s.shape([[50, 29], [66, 24], [76, 40], [68, 56], [62, 42]], 'mint');
        s.shape([[0, 61], [6, 50], [20, 55], [30, 61]], 'sheet');
        return;
      }
      s.shape([[14, 16], [66, 16], [76, 40], [4, 40]], 'sheet');
      s.shape([[22, 15], [58, 15], [60, 23], [20, 23]], 'sheetDark');
      s.shape([[23, 13], [57, 13], [58, 20], [22, 20]], 'sheet');
      s.shape([[10, 27], [70, 27], [76, 41], [4, 41]], 'mint');
      s.line([10, 27], [70, 27], 'mintDark', 2);
      frame();
    },
  },
  'fallen-bed': {
    name: 'Overturned bed', width: 1.08, height: 0.72,
    draw(s, isOpened) {
      // On its side, with the wheels towards the viewer.
      s.shape([[0, 62], [20, 50], [54, 54], [76, 71], [30, 71], [6, 71]], 'sheet');
      s.shape([[30, 71], [50, 58], [76, 71]], 'sheetDark');
      s.shape([[14, 12], [100, 2], [104, 58], [20, 66]], 'ink');
      s.shape([[16, 14], [98, 4], [102, 56], [22, 63]], 'metal');
      s.shape([[21, 19], [94, 10], [97, 51], [26, 58]], 'hole');
      for (let i = 0; i < 6; i++) s.line([32 + i * 11, 18 - i * 1.3], [36 + i * 11, 56 - i], 'metalDark', 2);
      s.line([22, 38], [96, 30], 'metalLight', 2);
      if (!isOpened) {
        s.shape([[84, 2], [106, 8], [107, 68], [98, 66]], 'mint');
        s.line([84, 2], [98, 66], 'mintDark', 2);
      }
      for (const [x, y] of [[13, 13], [17, 60], [92, 4], [100, 62]] as const) wheel(s, x, y, 5);
      if (!isOpened) return;
      // The mattress pulled out onto the floor and slit open.
      ticking(s, [[32, 40], [96, 34], [107, 66], [36, 71]]);
      s.line([52, 44], [86, 62], 'ink', 4);
      for (const [x, y] of [[58, 45], [70, 58], [80, 52], [90, 64]] as const) s.oval(x, y, 6, 3, 'sheet');
    },
  },
  'operating-table': {
    name: 'Operating table', width: 0.94, height: 1.18, isTall: true,
    draw(s, isOpened) {
      const foot = () => {
        s.box(38, 92, 18, 18, METAL);
        s.box(26, 109, 42, 9, { light: 'metal', main: 'metalDark', dark: 'ink' });
      };
      // The lamp hangs over it.
      s.rect(46, 0, 4, 12, 'metal');
      if (isOpened) {
        // Knocked aside and dark, the table stripped and its drapes on the floor.
        s.line([48, 10], [68, 30], 'metal', 4);
        s.shape([[50, 22], [82, 38], [74, 50], [46, 30]], 'ink');
        s.shape([[52, 24], [79, 38], [73, 46], [49, 30]], 'metalDark');
        s.shape([[16, 70], [78, 70], [93, 86], [1, 86]], 'metalLight');
        s.shape([[24, 73], [70, 73], [80, 83], [14, 83]], 'metal');
        s.box(0, 85, 94, 7, METAL);
        foot();
        s.line([12, 86], [8, 104], 'woodDark', 3);
        s.line([80, 86], [84, 100], 'woodDark', 3);
        s.shape([[0, 118], [6, 100], [20, 106], [32, 98], [44, 118]], 'mintDark');
        s.shape([[6, 114], [14, 104], [24, 110], [30, 104], [34, 116]], 'mint');
        s.shape([[56, 118], [66, 108], [80, 112], [94, 118]], 'mintDark');
        return;
      }
      s.oval(48, 18, 32, 9, 'ink');
      s.oval(48, 17, 30, 7, 'metal');
      s.oval(48, 21, 26, 4, 'line');
      for (const x of [31, 48, 65]) s.oval(x, 21, 5, 2, 'sheet');
      s.shape([[16, 70], [78, 70], [93, 86], [1, 86]], 'leafDark');
      s.shape([[28, 70], [66, 70], [71, 78], [23, 78]], 'mintDark');
      s.box(0, 85, 94, 7, METAL);
      s.shape([[6, 90], [40, 90], [34, 106], [12, 103]], 'mintDark');
      foot();
    },
  },
  trolley: {
    name: 'Trolley', width: 0.62, height: 0.62,
    draw(s, isOpened) {
      const frame = () => {
        for (const x of [3, 56]) {
          s.rect(x, 18, 3, 37, 'metal');
          wheel(s, x + 1, 58, 3);
        }
        s.box(3, 42, 56, 5, METAL);
      };
      if (isOpened) {
        // Both shelves swept bare, and the tray tipped over on the floor.
        s.shape([[7, 6], [55, 6], [61, 15], [1, 15]], 'metal');
        s.rect(0, 15, 62, 4, 'metalDark');
        frame();
        s.shape([[2, 8], [24, 10], [20, 40], [28, 61], [8, 61], [10, 36]], 'sheet');
        s.line([12, 14], [14, 58], 'sheetDark', 2);
        s.shape([[28, 44], [58, 30], [62, 54], [38, 62]], 'ink');
        s.shape([[31, 45], [56, 34], [59, 52], [39, 59]], 'metalLight');
        s.rect(44, 57, 14, 5, 'clothRed');
        s.line([24, 56], [36, 61], 'metalLight', 2);
        return;
      }
      s.shape([[7, 6], [55, 6], [61, 15], [1, 15]], 'metalLight');
      s.rect(0, 15, 62, 4, 'metalDark');
      s.rect(12, 9, 16, 2, 'mintDark');
      s.line([34, 9], [46, 12], 'metalDark');
      s.line([36, 7], [50, 9], 'metalDark');
      s.box(18, 1, 8, 10, { light: 'sheet', main: 'glass', dark: 'tileDark' });
      frame();
      s.box(12, 32, 20, 10, { light: 'sheet', main: 'sheetDark', dark: 'metal' });
      s.rect(38, 36, 10, 6, 'clothRedDark');
    },
  },
  files: {
    name: 'Filing cabinet', width: 0.56, height: 0.98, isTall: true,
    draw(s, isOpened) {
      const paint = { light: 'weed', main: 'weedDark', dark: 'leafDeep' } as const;
      s.box(0, 6, 56, 92, paint);
      s.rect(1, 6, 54, 4, 'weed');
      if (isOpened) {
        // Two drawers gone, one hanging by a corner, and the files all over the floor.
        for (const y of [12, 33, 54]) s.rect(4, y, 48, 20, 'hole');
        s.box(4, 75, 48, 19, paint);
        s.shape([[2, 34], [50, 46], [46, 66], [0, 52]], 'ink');
        s.shape([[4, 36], [48, 47], [45, 63], [2, 50]], 'weed');
        s.line([16, 45], [32, 49], 'paper', 3);
        litter(s, [[1, 84], [13, 90], [24, 79], [36, 88], [42, 74], [30, 68], [10, 70]]);
        return;
      }
      for (const [i, y] of [12, 33, 54, 75].entries()) {
        const out = i === 1 ? 4 : 0;
        if (out) s.rect(4, y, 48, 20, 'ink');
        s.box(4 - out / 2, y + out, 48 + out, 19, paint);
        s.rect(20, y + 4 + out, 16, 5, 'paper');
        s.rect(22, y + 12 + out, 12, 2, 'metalLight');
      }
      s.shape([[8, 33], [30, 28], [46, 33], [46, 38], [8, 38]], 'paper');
      s.rect(6, 0, 30, 7, 'sheetDark');
      s.rect(6, 3, 30, 1, 'metalDark');
    },
  },
  slab: {
    name: 'Slab', width: 0.98, height: 0.6,
    draw(s, isOpened) {
      s.shape([[14, 10], [84, 10], [97, 26], [1, 26]], 'metalLight');
      s.shape([[20, 12], [78, 12], [86, 23], [12, 23]], 'metal');
      s.oval(49, 19, 4, 1, 'ink');
      s.rect(0, 26, 98, 5, 'metalDark');
      if (!isOpened) {
        s.shape([[58, 6], [82, 9], [92, 27], [90, 42], [66, 38], [62, 20]], 'sheetDark');
        s.shape([[60, 6], [80, 9], [84, 27], [68, 26]], 'sheet');
      }
      s.box(38, 31, 22, 28, { light: 'tileLight', main: 'tile', dark: 'tileDark' });
      s.rect(30, 55, 38, 5, 'metalDark');
      if (!isOpened) return;
      // The sheet dragged off into a heap on the floor.
      s.shape([[0, 59], [12, 40], [30, 47], [46, 38], [64, 50], [80, 42], [97, 59]], 'sheetDark');
      s.shape([[6, 57], [14, 44], [30, 53], [46, 42], [60, 56], [78, 47], [88, 57]], 'sheet');
    },
  },
};
