import type { ItemType, Sex } from '../sim/index.ts';
import { hash } from './noise.ts';
import { INK, type ColourName } from './palette.ts';
import type { Sprite } from './sprites.ts';

/** Placeholder art for people seen from close by, put together from simple shapes. */

export interface Figure {
  /** Gives the same person the same clothes every time. */
  id: number;
  sex: Sex;
  apparentAge: number;
  /** Has a look of their own: pale hair, a long black coat and a red scarf. */
  isKiller?: true;
  /** `busy` is crouched over a bag, seen from behind. `wary` holds up a hand, and `threaten` the weapon. */
  pose: 'standing' | 'away' | 'low' | 'lying' | 'busy' | 'wary' | 'threaten';
  /** Null for nothing that can be seen. */
  weapon: ItemType | null;
}

const WIDTH = 60;
const HEIGHT = 112;
const CENTRE = 32;
type Shades = readonly [light: ColourName, mid: ColourName, dark: ColourName];

const CLOTHES: readonly Shades[] = [
  ['jacketLight', 'jacket', 'jacketDark'],
  ['mint', 'mintDark', 'leafDeep'],
  ['woodLight', 'wood', 'woodDark'],
  ['clothBlue', 'clothBlueDark', 'jacketDark'],
  ['paperRose', 'clothRed', 'clothRedDark'],
  ['concrete', 'concreteDark', 'steel'],
  ['weed', 'weedDark', 'leafDeep'],
];
const TROUSERS: readonly Shades[] = [
  ['trousers', 'trousersDark', 'hole'],
  ['clothBlueDark', 'jacketDark', 'hole'],
  ['earth', 'earthDark', 'woodDeep'],
];
const HAIR: readonly Shades[] = [
  ['hairLight', 'hair', 'hole'],
  ['trunk', 'woodDeep', 'hole'],
  ['hairLight', 'hair', 'ink'],
];
const GREY: Shades = ['concreteLight', 'concrete', 'concreteDark'];
const KILLER_COAT: Shades = ['steel', 'hole', 'ink'];
const KILLER_HAIR: Shades = ['paper', 'sandLight', 'sandDark'];
const SCARF: Shades = ['collarLight', 'clothRed', 'clothRedDark'];

/** Lit from the left. `at` runs from -1 to 1 across a shape. */
const shade = ([light, mid, dark]: Shades, at: number): ColourName => (at < -0.35 ? light : at < 0.45 ? mid : dark);

/** How far a point is across a limb from one joint to another, from -1 to 1, or null outside it. */
function limb(x: number, y: number, ax: number, ay: number, bx: number, by: number, radius: number): number | null {
  const [dx, dy] = [bx - ax, by - ay];
  const along = Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
  const [ox, oy] = [x - ax - along * dx, y - ay - along * dy];
  return Math.hypot(ox, oy) > radius ? null : ox / radius;
}

/** `x` and `y` from the hand that holds it. Up is negative. */
function weaponInk(type: ItemType, x: number, y: number): ColourName | null {
  const shaft = (length: number, half = 1): ColourName | null =>
    Math.abs(x) <= half && y <= 4 && y > -length ? (x < 0 ? 'woodLight' : 'woodDark') : null;
  switch (type) {
    case 'knife':
      if (y > -5) return shaft(5);
      return y > -20 && x >= -1 && x <= 2 && y > -20 + (x + 1) * 2 ? (x < 1 ? 'metalLight' : 'metal') : null;
    case 'fork':
      if (y > -12) return Math.abs(x) <= 1 && y <= 4 ? 'metal' : null;
      return y > -20 && (x === -3 || x === 0 || x === 3 || y === -12) && Math.abs(x) <= 3 ? 'metalLight' : null;
    case 'axe': {
      const isHead = y < -20 && y > -33 && x >= -13 && x <= 2 && Math.abs(y + 26) < 3 - x * 0.3;
      return isHead ? (x < -10 ? 'metalLight' : 'metal') : shaft(33);
    }
    case 'sickle': {
      const [far, near] = [Math.hypot(x + 6, y + 17), Math.hypot(x + 7, y + 15)];
      if (far < 11 && near > 9 && y < -8) return far > 10 ? 'metalLight' : 'metal';
      return shaft(9);
    }
    case 'bat':
      return shaft(34, y < -12 ? 3 : y < -4 ? 2 : 1);
    case 'frying-pan': {
      const from = Math.hypot(x, y + 20);
      if (from < 10) return from > 8 ? 'metal' : from > 6 ? 'metalDark' : 'steel';
      return y > -11 && y <= 4 && Math.abs(x) <= 1 ? 'metalDark' : null;
    }
    case 'pot-lid': {
      const from = Math.hypot(x, y);
      if (from < 3) return 'brass';
      return from < 13 ? (from > 11 ? 'metalDark' : x + y < -4 ? 'metalLight' : 'metal') : null;
    }
    case 'automatic': {
      // Longer than the pistol, with a long magazine in front of the grip and a stock behind it.
      if (y <= -2 && y > -8 && x >= -13 && x <= 6) return y === -7 ? 'metal' : 'steel';
      if (x > 6 && x <= 13 && y >= -5 && y < 3 && (x === 13 || y === -5 || y === 2)) return 'metalDark';
      if (x >= -11 && x <= -7 && y > -2 && y < 14) return x === -11 ? 'metal' : 'metalDark';
      return y > -2 && y < 6 && x >= -2 && x <= 2 ? 'hole' : null;
    }
    case 'pistol':
      if (y <= -2 && y > -8 && x >= -12 && x <= 2) return y === -7 ? 'metal' : 'steel';
      return y > -2 && y < 6 && x >= -2 && x <= 2 ? 'hole' : null;
    case 'crossbow': {
      const bend = -10 + (x * x) / 40;
      if (Math.abs(y - bend) < 1.5 && Math.abs(x) < 17) return 'woodLight';
      if (y === -2 && Math.abs(x) < 16) return 'sheetDark';
      return Math.abs(x) <= 2 && y > -14 && y < 8 ? (x < 0 ? 'wood' : 'woodDark') : null;
    }
    default:
      return null;
  }
}

const picked = <T>(list: readonly T[], id: number, salt: number): T => list[hash(id, salt, 77) % list.length] as T;

/** What someone wears, and the colour of their hair: the same however close they are seen. */
export function wornBy({ id, apparentAge, isKiller }: Pick<Figure, 'id' | 'apparentAge' | 'isKiller'>) {
  return {
    clothes: isKiller ? KILLER_COAT : picked(CLOTHES, id, 1),
    trousers: isKiller ? KILLER_COAT : picked(TROUSERS, id, 2),
    hair: isKiller ? KILLER_HAIR : apparentAge >= 50 ? GREY : picked(HAIR, id, 3),
  };
}

function paint({ id, sex, apparentAge, isKiller, pose, weapon }: Figure): Sprite {
  const pick = <T>(list: readonly T[], salt: number): T => picked(list, id, salt);
  const { clothes, trousers, hair } = wornBy({ id, apparentAge, ...(isKiller && { isKiller }) });
  const skin: Shades = pick([['skin', 'skin', 'skinDark'], ['skin', 'skinDark', 'wood']] as const, 4);
  const isLongHaired = sex === 'female' ? hash(id, 5, 77) % 4 !== 0 : hash(id, 5, 77) % 6 === 0;
  const shoulders = sex === 'female' ? 12 : 15;
  const isBusy = pose === 'busy';
  const isAway = pose === 'away' || isBusy;
  const isLow = pose === 'low' || isBusy;
  const isWary = pose === 'wary';
  const isThreat = pose === 'threaten';
  /** How far the head is bowed. */
  const bow = isBusy ? 5 : 0;
  const height = isLow ? 92 : HEIGHT;
  // The hand on the left of the picture holds the weapon.
  const hand = isThreat
    ? { x: CENTRE - shoulders - 6, y: 34 }
    : weapon
      ? { x: CENTRE - 17, y: 50 }
      : { x: CENTRE - shoulders - 5, y: 66 };
  // The other one hangs, unless it is held up or reaches into the bag.
  const other = isWary
    ? { elbow: { x: CENTRE + shoulders + 5, y: 42 }, hand: { x: CENTRE + shoulders + 8, y: 22 } }
    : isBusy
      ? { elbow: { x: CENTRE + shoulders + 6, y: 52 }, hand: { x: CENTRE + 20, y: 72 } }
      : { elbow: { x: CENTRE + shoulders + 3, y: 48 }, hand: { x: CENTRE + shoulders + 4, y: 63 } };
  // Both are up for someone with empty hands who backs off.
  const isOpen = isWary && !weapon;
  if (isOpen) Object.assign(hand, { x: 2 * CENTRE - other.hand.x, y: other.hand.y });

  const inkAt = (px: number, y: number): ColourName | null => {
    const x = px - CENTRE;
    if (isBusy) {
      // The bag they are going through, on the ground beside them and in front of the arm.
      const [bx, by] = [px - (CENTRE + 19), y - 81];
      if (Math.abs(bx) <= 8 && by >= -7 && by <= 8) return by < -4 ? 'woodLight' : bx === -3 || bx === 3 ? 'woodDeep' : bx < 2 ? 'wood' : 'woodDark';
    }
    if (weapon) {
      const ink = weaponInk(weapon, px - hand.x, y - hand.y);
      if (ink) return ink;
    }
    if (Math.hypot(px - hand.x, y - hand.y) < 4) return shade(skin, (px - hand.x) / 4);
    const elbow = isOpen
      ? { x: 2 * CENTRE - other.elbow.x, y: other.elbow.y }
      : isThreat
        ? { x: CENTRE - shoulders - 6, y: 47 }
        : weapon
          ? { x: CENTRE - shoulders - 5, y: 49 }
          : { x: CENTRE - shoulders - 3, y: 48 };
    const upper = limb(px, y, CENTRE - shoulders + 1, 34, elbow.x, elbow.y, 5);
    const lower = limb(px, y, elbow.x, elbow.y, hand.x, hand.y - 2, 4);
    if (lower !== null && (weapon || isOpen)) return shade(clothes, lower);

    const head = (x / 8) ** 2 + ((y - bow - 14) / 10.5) ** 2;
    if (head <= 1) {
      const isHair = isAway || y < 8 || (Math.abs(x) > 6 && y < (isLongHaired ? 25 : 14)) || (y < 10 && x > -3 + (id % 3) * 2);
      if (isHair) return shade(hair, x / 8);
      if (y === 14 && (Math.abs(x) === 3 || Math.abs(x) === 4)) return 'ink';
      if (y === 12 && Math.abs(x) >= 2 && Math.abs(x) <= 5) return hair[1];
      if (y === 20 && Math.abs(x) <= 2) return 'skinDark';
      if (y > 14 && y < 18 && x === 1) return skin[2];
      return shade(skin, x / 8);
    }
    if (isKiller) {
      // Around the neck under the collar, with one end hanging down.
      if (y >= 29 && y < 35 && Math.abs(x) <= 8) return shade(SCARF, x / 8);
      if (y >= 35 && y < 58 && x >= 3 && x <= 7) return shade(SCARF, (x - 5) / 2);
    }
    if (isLongHaired && y > 10 && y < 34 && Math.abs(x) <= 10 && (isAway || Math.abs(x) >= 6)) return shade(hair, x / 10);
    if (y >= 23 && y < 31 && Math.abs(x) <= 4) {
      // Everyone wears one.
      if (y >= 26 && y <= 28) return !isAway && y === 27 && Math.abs(x) <= 1 ? 'collarLight' : x < 0 ? 'collar' : 'metalDark';
      return shade(skin, x / 4);
    }

    const waist = sex === 'female' ? 9 : 12;
    if (y >= 29 && y < 68) {
      const slope = y < 34 ? (34 - y) * 1.6 : 0;
      const half = shoulders - slope - ((shoulders - waist) * Math.min(1, Math.max(0, y - 38) / 18));
      if (Math.abs(x) <= half) {
        if (y >= 65) return 'hole';
        if (!isAway && Math.abs(x) <= 3 - (y - 29) / 4) return 'shirt';
        if (!isAway && x === 0) return clothes[2];
        return shade(clothes, x / half);
      }
    }
    if (upper !== null) return isKiller && y >= 39 && y < 44 ? shade(SCARF, upper) : shade(clothes, upper);
    if (lower !== null) return shade(clothes, lower);
    if (Math.hypot(px - other.hand.x, y - other.hand.y - (isWary ? 0 : 3)) < 4) return shade(skin, 0.6);
    const [otherUpper, otherLower] = [
      limb(px, y, CENTRE + shoulders - 1, 34, other.elbow.x, other.elbow.y, 5),
      limb(px, y, other.elbow.x, other.elbow.y, other.hand.x, other.hand.y, 4),
    ];
    if (otherUpper !== null || otherLower !== null) return shade(clothes, (otherUpper ?? otherLower ?? 0) + 0.3);

    // The coat reaches the knees, and flares.
    if (isKiller && !isLow && y >= 65 && y < 88) {
      const half = waist + (y - 65) / 4;
      if (Math.abs(x) <= half) return !isAway && x === 0 ? 'clothRedDark' : shade(clothes, x / half);
    }
    for (const side of [-1, 1]) {
      if (isLow) {
        // Crouching: thighs towards the eye, and boots just under them.
        const thigh = limb(px, y, CENTRE + side * 6, 68, CENTRE + side * 13, 76, 7);
        if (thigh !== null) return shade(trousers, thigh);
        if (Math.abs(x - side * 13) < 5 && y > 78 && y < 91) return y > 85 ? 'boot' : trousers[1];
      } else {
        const leg = limb(px, y, CENTRE + side * 5, 66, CENTRE + side * 8, 100, 6 - (y - 66) / 22);
        if (leg !== null && y < 99) return shade(trousers, leg);
        if (Math.abs(x - side * 9) < 6 && y >= 98 && y < 110) return y > 107 ? 'hole' : 'boot';
      }
    }
    return null;
  };

  const pixels = new Uint8Array(WIDTH * height);
  for (let i = 0; i < pixels.length; i++) {
    const ink = inkAt(i % WIDTH, Math.floor(i / WIDTH));
    if (ink) pixels[i] = INK[ink];
  }
  return outlined({ width: WIDTH, height, pixels });
}

/** A dark line around everything, to stand out from any background. */
function outlined({ width, height, pixels }: Sprite): Sprite {
  const drawn = pixels.map((ink, i) => {
    if (ink !== 0) return ink;
    const x = i % width;
    const isBeside =
      (x > 0 && pixels[i - 1] !== 0) || (x < width - 1 && pixels[i + 1] !== 0) || pixels[i - width] || pixels[i + width];
    return isBeside ? INK.ink : 0;
  });
  return { width, height, pixels: drawn };
}

/** Turned on its side, head to the left. */
function laidDown({ width, height, pixels }: Sprite): Sprite {
  const turned = new Uint8Array(pixels.length);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) turned[(width - 1 - x) * height + y] = pixels[y * width + x] as number;
  }
  return { width: height, height: width, pixels: turned };
}

const painted = new Map<string, Sprite>();

export function figureSprite(figure: Figure): Sprite {
  const key = JSON.stringify(figure);
  let sprite = painted.get(key);
  if (!sprite) {
    sprite = figure.pose === 'lying' ? laidDown(paint({ ...figure, pose: 'standing', weapon: null })) : paint(figure);
    if (painted.size > 60) painted.clear();
    painted.set(key, sprite);
  }
  return sprite;
}
