import type { ThingKind } from '../../sim/index.ts';
import { DARK_WOOD, ENAMEL, METAL, Sketch, WOOD } from '../sketch.ts';
import { pictureOf as thingSprite, THING_ART } from '../thingArt.ts';
import { thingName } from '../placeText.ts';
import { pictureOf, type Picture } from './picture.ts';
import { SEARCHABLE, wheel, type Piece } from './searchedArt.ts';

/** Furniture that stands in the rooms of a large place: what the houses have, and what only a hospital has. */

const HOSPITAL: Readonly<Record<string, Piece>> = {
  ...SEARCHABLE,
  barricade: {
    name: 'Barricade', width: 1.2, height: 0.96, isTall: true,
    draw(s) {
      s.box(8, 38, 60, 56, DARK_WOOD);
      s.box(13, 43, 50, 20, WOOD);
      s.box(13, 67, 50, 22, WOOD);
      s.rect(36, 52, 6, 2, 'brass');
      s.rect(36, 77, 6, 2, 'brass');
      s.box(66, 52, 48, 42, METAL);
      s.rect(70, 57, 40, 14, 'metalDark');
      s.rect(70, 75, 40, 15, 'metalDark');
      // A table on its side, and a chair on top.
      s.shape([[22, 14], [96, 24], [94, 46], [18, 38]], 'ink');
      s.shape([[24, 16], [94, 26], [92, 43], [20, 36]], 'woodLight');
      s.line([24, 26], [92, 35], 'wood', 2);
      s.line([30, 36], [24, 58], 'woodDark', 4);
      s.line([88, 42], [94, 66], 'woodDark', 4);
      s.box(48, 2, 24, 18, { light: 'clothRed', main: 'clothRed', dark: 'clothRedDark' });
      s.line([49, 19], [42, 30], 'metalLight', 2);
      s.line([71, 19], [79, 30], 'metalLight', 2);
      s.line([4, 93], [58, 22], 'ink', 6);
      s.line([5, 93], [59, 22], 'woodLight', 4);
      s.line([112, 93], [76, 30], 'ink', 6);
      s.line([113, 93], [77, 30], 'wood', 4);
    },
  },
  wheelchair: {
    name: 'Wheelchair', width: 0.56, height: 0.68,
    draw(s) {
      s.box(12, 4, 32, 30, { light: 'clothBlue', main: 'clothBlueDark', dark: 'jacketDark' });
      s.rect(8, 0, 3, 36, 'metalLight');
      s.rect(45, 0, 3, 36, 'metalLight');
      s.rect(4, 0, 7, 3, 'ink');
      s.rect(45, 0, 7, 3, 'ink');
      s.shape([[12, 34], [44, 34], [47, 42], [9, 42]], 'clothBlue');
      s.rect(9, 42, 38, 3, 'ink');
      for (const x of [6, 50]) {
        s.oval(x, 45, 5, 20, 'ink');
        s.oval(x, 45, 3, 17, 'metal');
        s.oval(x, 45, 1, 15, 'ink');
      }
      for (const x of [17, 35]) {
        s.rect(x, 45, 2, 14, 'metal');
        s.rect(x - 2, 58, 8, 3, 'metalDark');
      }
    },
  },
  chairs: {
    name: 'Chairs', width: 1, height: 0.62,
    draw(s) {
      for (const [i, x] of [2, 35, 68].entries()) {
        s.box(x, i === 1 ? 4 : 0, 30, 28, { light: 'straw', main: 'brass', dark: 'strawDark' });
        s.shape([[x + 1, 30], [x + 29, 30], [x + 31, 42], [x - 1, 42]], 'brass');
        s.rect(x - 1, 42, 32, 3, 'strawDark');
      }
      s.rect(0, 45, 100, 3, 'metalDark');
      for (const x of [6, 48, 90]) {
        s.rect(x, 48, 3, 13, 'metal');
        s.rect(x - 4, 59, 11, 3, 'metalDark');
      }
    },
  },
  'x-ray-machine': {
    name: 'X-ray machine', width: 1.1, height: 1.14, isTall: true,
    draw(s) {
      s.box(82, 0, 14, 112, METAL);
      s.box(40, 10, 48, 10, METAL);
      s.box(20, 4, 34, 26, ENAMEL);
      s.rect(25, 9, 14, 8, 'leafDeep');
      s.rect(27, 12, 9, 2, 'mint');
      s.shape([[26, 30], [48, 30], [44, 42], [30, 42]], 'steel');
      s.rect(31, 42, 12, 2, 'brass');
      s.shape([[8, 74], [74, 74], [82, 84], [0, 84]], 'jacketDark');
      s.shape([[24, 74], [52, 74], [54, 82], [20, 82]], 'clothBlueDark');
      s.box(0, 84, 84, 8, ENAMEL);
      s.box(12, 92, 12, 21, METAL);
      s.box(58, 92, 12, 21, METAL);
      s.box(74, 104, 34, 10, METAL);
    },
  },
  drip: {
    name: 'Drip stand', width: 0.36, height: 1.02,
    draw(s) {
      s.rect(17, 4, 3, 90, 'metalLight');
      s.rect(19, 4, 1, 90, 'metalDark');
      s.rect(5, 4, 27, 2, 'metalLight');
      s.box(3, 10, 11, 20, { light: 'sheet', main: 'glass', dark: 'tileDark' });
      s.rect(5, 20, 7, 8, 'brass');
      for (let y = 30; y < 62; y++) s.rect(8 + Math.round(Math.sin(y / 7) * 3), y, 1, 1, 'sheet');
      s.line([18, 90], [4, 97], 'metal', 3);
      s.line([18, 90], [31, 97], 'metal', 3);
      wheel(s, 5, 98, 3);
      wheel(s, 31, 98, 3);
    },
  },
  boiler: {
    name: 'Boiler', width: 1, height: 1.2, isTall: true,
    draw(s) {
      s.box(70, 0, 14, 40, { light: 'roof', main: 'brick', dark: 'brickDark' });
      s.box(8, 16, 84, 98, { light: 'roof', main: 'brickDark', dark: 'woodDeep' });
      s.each((x, y) => (x > 9 && x < 91 && y > 17 && y < 112 && (y === 40 || y === 88) ? 'ink' : null));
      for (let x = 14; x < 90; x += 11) for (const y of [36, 84]) s.rect(x, y, 3, 3, 'roof');
      s.oval(50, 64, 22, 20, 'ink');
      s.oval(50, 64, 19, 17, 'steel');
      s.oval(50, 64, 12, 10, 'hole');
      for (let y = 58; y < 72; y += 4) s.rect(40, y, 20, 1, 'metalDark');
      s.rect(68, 62, 8, 5, 'metalLight');
      s.oval(28, 28, 8, 8, 'ink');
      s.oval(28, 28, 6, 6, 'sheet');
      s.line([28, 28], [32, 24], 'clothRed');
      s.rect(12, 113, 12, 7, 'ink');
      s.rect(76, 113, 12, 7, 'ink');
    },
  },
};

/** Pixels of art for each unit of real size. */
const DETAIL = 100;
/** Real size of a tile, as in the rooms of houses, where a wall is 1.25 high. */
export const TILE_SIZE = 1.5;
/** Things are a little large for their size, or they would look lost on their tiles. */
const ENLARGED = { low: 1.35, tall: 1.18 } as const;

export interface FurnitureView {
  name: string;
  picture: Picture;
  /** Once it has been searched. Of the same size. */
  opened: Picture;
  /** In tiles. */
  width: number;
  height: number;
  above: number;
  /** Stands with its back to a wall. */
  isTall: boolean;
}

const known = new Map<string, FurnitureView>();
const isThing = (kind: string): kind is ThingKind => Object.hasOwn(THING_ART, kind);

export function furnitureView(kind: string): FurnitureView {
  let view = known.get(kind);
  if (!view) known.set(kind, (view = makeView(kind)));
  return view;
}

function makeView(kind: string): FurnitureView {
  const piece = HOSPITAL[kind];
  const isTall = piece ? piece.isTall === true : isThing(kind) && THING_ART[kind].stands === 'against-wall';
  const inTiles = (size: number) => (size * ENLARGED[isTall ? 'tall' : 'low']) / TILE_SIZE;
  if (piece) {
    const painted = (isOpened: boolean) => {
      const sketch = new Sketch(Math.round(piece.width * DETAIL), Math.round(piece.height * DETAIL));
      piece.draw(sketch, isOpened);
      return pictureOf(sketch);
    };
    return {
      name: piece.name,
      picture: painted(false),
      opened: painted(true),
      width: inTiles(piece.width),
      height: Math.min(0.82, inTiles(piece.height)),
      above: 0,
      isTall,
    };
  }
  if (!isThing(kind)) throw new Error(`Nothing is known about furniture of the kind "${kind}"`);
  const { width, height, above = 0 } = THING_ART[kind];
  return {
    name: thingName(kind),
    picture: pictureOf(thingSprite(kind, false, 'ward')),
    opened: pictureOf(thingSprite(kind, true, 'ward')),
    width: inTiles(width),
    height: Math.min(0.82, inTiles(height)),
    above: above / TILE_SIZE,
    isTall,
  };
}
