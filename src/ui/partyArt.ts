import type { Direction } from '../sim/index.ts';
import { wornBy } from './figureArt.ts';
import { createRoomPalette } from './palette.ts';
import type { PartyMember } from './party.ts';
import { NOTHING } from './placeView.ts';
import { SCREEN, WINDOW, type Point } from './screen.ts';
import { SLEEP_MARK, smallPerson, type Sprite } from './sprites.ts';

/** How companions look and where in a picture they go. Placeholder art. */

const painted = new Map<string, ReturnType<typeof smallPerson>>();

function spritesOf(member: PartyMember): ReturnType<typeof smallPerson> {
  const worn = wornBy(member);
  const key = JSON.stringify(worn);
  let sprites = painted.get(key);
  if (!sprites) {
    sprites = smallPerson(worn);
    painted.set(key, sprites);
  }
  return sprites;
}

export interface MemberPicture {
  body: Sprite;
  /** The "z" of a sleeper, from the top left of the body. */
  mark: ({ sprite: Sprite } & Point) | null;
}

/** Whoever is awake faces as given. A sleeper lies with the head to `head`. */
export function pictureOfMember(member: PartyMember, facing: Direction, frame: 0 | 1 | 2, head: 'west' | 'east'): MemberPicture {
  const { walking, asleep } = spritesOf(member);
  if (!member.isAsleep) return { body: walking[facing][frame], mark: null };
  const body = asleep[head];
  const x = head === 'west' ? 2 : body.width - SLEEP_MARK.width - 2;
  return { body, mark: { sprite: SLEEP_MARK, x, y: -SLEEP_MARK.height } };
}

/** One sprite of a body with its mark over it, as wide as the body. */
export function withMark(body: Sprite, mark: NonNullable<MemberPicture['mark']>): Sprite {
  const above = -mark.y;
  const { width } = body;
  const pixels = new Uint8Array(width * (body.height + above));
  pixels.set(body.pixels, width * above);
  const { sprite, x } = mark;
  sprite.pixels.forEach((ink, i) => {
    if (ink !== 0) pixels[Math.floor(i / sprite.width) * width + x + (i % sprite.width)] = ink;
  });
  return { width, height: body.height + above, pixels };
}

/** Half the width of the player, and a little room. */
export const CLEAR_OF_PLAYER = 9;
/** Down from the player's feet, for the first pair, the second and the third. */
const RANKS = [0, 14, -13] as const;

/** Where companions close by go on the map, from the player's feet: left and right in turn, never over them. */
export function placesBeside(members: readonly PartyMember[]): ({ member: PartyMember } & Point)[] {
  return members
    .map((member, i) => {
      const side = i % 2 === 0 ? -1 : 1;
      const width = member.isAsleep ? 24 : 16;
      return { member, x: side * (CLEAR_OF_PLAYER + width / 2 + 1), y: RANKS[Math.floor(i / 2) % RANKS.length] as number };
    })
    .sort((a, b) => a.y - b.y);
}

/** Pixels of the game for each of the art, in a building. */
const INSIDE_SCALE = 2;
/** Rows of the window where feet go: first at the foot of a room, and above the words along a large place. */
const ROOM_FEET = [118, 104] as const;
const CORRIDOR_FEET = [106] as const;
const EDGE = 2;

interface Spot {
  left: number;
  top: number;
  picture: Sprite;
}

/**
 * Where each companion goes in the picture of a building, in pixels of the window. They stand to the sides,
 * seen from behind like someone who came in with the player. `owners` says where things that can be clicked
 * show: companions go where they are in the way of the least.
 */
export function placesInside(members: readonly PartyMember[], owners: Uint8Array | null): Spot[] {
  const taken = new Uint8Array(WINDOW.width * WINDOW.height);
  return members.map((member, i) => {
    const isLeftFirst = i % 2 === 0;
    let best: { spot: Spot; cost: number } | null = null;
    for (const feet of owners ? ROOM_FEET : CORRIDOR_FEET) {
      for (const step of [0, 1]) {
        for (const isLeft of [isLeftFirst, !isLeftFirst]) {
          const { body, mark } = pictureOfMember(member, 'north', 0, isLeft ? 'west' : 'east');
          const picture = mark ? withMark(body, mark) : body;
          const width = picture.width * INSIDE_SCALE;
          const out = EDGE + step * (width + EDGE);
          const spot = { left: isLeft ? out : WINDOW.width - out - width, top: feet - picture.height * INSIDE_SCALE, picture };
          let cost = 0;
          forEachPixel(spot, (at) => {
            cost += (taken[at] as number) * 1000 + (owners && owners[at] !== NOTHING ? 1 : 0);
          });
          if (!best || cost < best.cost) best = { spot, cost };
        }
      }
    }
    const { spot } = best as NonNullable<typeof best>;
    forEachPixel(spot, (at) => (taken[at] = 1));
    return spot;
  });
}

/** Each pixel of the window that a sprite drawn there would colour. */
function forEachPixel({ left, top, picture }: Spot, visit: (at: number, ink: number) => void): void {
  const { width, height, pixels } = picture;
  for (let y = 0; y < height * INSIDE_SCALE; y++) {
    for (let x = 0; x < width * INSIDE_SCALE; x++) {
      const ink = pixels[Math.floor(y / INSIDE_SCALE) * width + Math.floor(x / INSIDE_SCALE)] as number;
      const [column, row] = [left + x, top + y];
      if (ink !== 0 && column >= 0 && row >= 0 && column < WINDOW.width && row < WINDOW.height) visit(row * WINDOW.width + column, ink);
    }
  }
}

let night = 0;
let colours = createRoomPalette(night);

/** Draw them over the picture of a building, but never over anything in it that can be clicked. */
export function drawPartyInside(target: Uint32Array, members: readonly PartyMember[], darkness: number, owners: Uint8Array | null): void {
  if (members.length === 0) return;
  if (darkness !== night) colours = createRoomPalette(darkness);
  night = darkness;
  for (const spot of placesInside(members, owners)) {
    forEachPixel(spot, (at, ink) => {
      if (owners && owners[at] !== NOTHING) return;
      const [column, row] = [at % WINDOW.width, Math.floor(at / WINDOW.width)];
      target[(WINDOW.top + row) * SCREEN.width + WINDOW.left + column] = colours[ink] as number;
    });
  }
}
