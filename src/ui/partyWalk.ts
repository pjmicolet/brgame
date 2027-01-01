import type { Direction, Position } from '../sim/index.ts';
import { FOLLOW_DISTANCE, FOOTING, LENS, NEAREST_DEPTH, PLAYER_ROW } from './mapCamera.ts';
import type { PartyMember, Snapshot } from './party.ts';
import { CLEAR_OF_PLAYER, placesBeside } from './partyArt.ts';
import { depthOfRow, scaleAtDepth, toScreen, type Point } from './projection.ts';
import { TILE } from './screen.ts';
import type { Walker } from './worldView.ts';

/** Where companions are on the map, also in the middle of a step. */

/** In ground pixels, so that several on a tile are all seen. */
const ON_ONE_TILE: readonly Point[] = [{ x: 0, y: 0 }, { x: -11, y: -6 }, { x: 11, y: -11 }];

/** Rows of tiles north and south of the player in which a companion could hide them, or be hidden by them. */
const CROWDED_ROWS = 3;
/** Two whose feet are closer than this on the screen hide each other. */
const TOO_CLOSE = 10;

/** How big someone is drawn at a distance: the player, at their own, is the size of the art. */
export function sizeAt(scale: number): number {
  const size = scale / scaleAtDepth(LENS, FOLLOW_DISTANCE);
  // Nearly the size of the art is drawn as the art, which keeps it crisp.
  return Math.abs(size - 1) < 0.1 ? 1 : size;
}

/** Where everyone comes to rest, in ground pixels. Those a way off are set aside from the player. */
function restingPlaces({ members, player }: Snapshot): Map<PartyMember['id'], Point> {
  const middle = { x: player.x * TILE + FOOTING.x, y: player.y * TILE + FOOTING.y };
  const places = new Map<PartyMember['id'], Point>();
  /** On the screen, from the player's feet. */
  const taken: Point[] = [];
  const put = (id: PartyMember['id'], from: Point) => {
    const depth = depthOfRow(LENS, PLAYER_ROW + from.y);
    taken.push(from);
    places.set(id, { x: middle.x + from.x / scaleAtDepth(LENS, depth), y: middle.y + FOLLOW_DISTANCE - depth });
  };
  for (const { member, x, y } of placesBeside(members.filter(({ isBeside }) => isBeside))) put(member.id, { x, y });

  const away = members.filter(({ isBeside }) => !isBeside);
  away.forEach((member, i) => {
    const { x, y } = member.position;
    const onTile = away.slice(0, i).filter(({ position }) => position.x === x && position.y === y).length;
    const apart = ON_ONE_TILE[onTile % ON_ONE_TILE.length] as Point;
    const foot = { x: x * TILE + FOOTING.x + apart.x, y: y * TILE + FOOTING.y + apart.y };
    const depth = middle.y + FOLLOW_DISTANCE - foot.y;
    if (depth < NEAREST_DEPTH) return;
    const scale = scaleAtDepth(LENS, depth);
    const side = Math.sign(x - player.x) || (i % 2 === 0 ? -1 : 1);
    let across = (foot.x - middle.x) * scale;
    const down = toScreen(LENS, { x: middle.x, y: middle.y + FOLLOW_DISTANCE }, foot)!.y - PLAYER_ROW;
    const halfWidth = ((member.isAsleep ? 24 : 16) * sizeAt(scale)) / 2;
    const clear = CLEAR_OF_PLAYER + halfWidth;
    if (Math.abs(y - player.y) <= CROWDED_ROWS && Math.abs(across) < clear) across = side * clear;
    while (taken.some((other) => Math.abs(other.x - across) < TOO_CLOSE && Math.abs(other.y - down) < TOO_CLOSE)) {
      across += side * TOO_CLOSE;
    }
    taken.push({ x: across, y: down });
    places.set(member.id, { x: middle.x + across / scale, y: foot.y });
  });
  return places;
}

const isWithinAStep = (a: Position, b: Position): boolean => Math.abs(a.x - b.x) + Math.abs(a.y - b.y) <= 1;

export interface OnMap {
  member: PartyMember;
  /** In ground pixels. */
  foot: Point;
  facing: Direction;
  frame: Walker['frame'];
}

/** The companions at this moment of the player's step, walking from where they were to where they are. */
export function peopleOnMap(now: Snapshot, before: Snapshot | null, player: Walker): OnMap[] {
  const places = restingPlaces(now);
  const former = before && restingPlaces(before);
  return now.members.flatMap((member) => {
    const to = places.get(member.id);
    if (!to) return [];
    const was = before?.members.find(({ id }) => id === member.id);
    const isNear =
      was && isWithinAStep(was.position, member.position) && isWithinAStep((before as Snapshot).player, now.player);
    const from = (isNear && former?.get(member.id)) || to;
    const { progress } = player;
    const foot = { x: from.x + (to.x - from.x) * progress, y: from.y + (to.y - from.y) * progress };
    const isStepping = member.hasStepped && progress < 1;
    // Those beside the player look the way the player does, until they walk elsewhere.
    const facing = member.isBeside && !isStepping ? player.facing : (member.heading ?? 'south');
    return [{ member, foot, facing, frame: isStepping ? player.frame : 0 }];
  });
}
