/**
 * Mode 7 style projection: a flat ground plane seen from a camera that always faces north.
 * Ground and sprites both go through here, so they always line up. Pure maths, no drawing.
 *
 * World units are ground pixels: x grows east and y grows south. Screen y grows downwards.
 */

import type { Direction } from '../sim/index.ts';

export interface Lens {
  /** Screen column straight ahead of the camera. */
  centreX: number;
  /** Screen row that the ground vanishes into. */
  horizonY: number;
  /** Camera height above the ground, in world units. */
  height: number;
  /** Screen pixels covered by one world unit at a depth of one. */
  focal: number;
}

/** Where the camera is over the ground. */
export interface Camera {
  x: number;
  y: number;
}

export interface Point {
  x: number;
  y: number;
}

export interface ScreenPoint extends Point {
  /** Screen pixels per world unit, for sizing an upright sprite standing at this point. */
  scale: number;
}

/** Build a lens that shows the ground at `depth` on row `y`, at `scale` screen pixels per unit. */
export function lensThrough(target: {
  centreX: number;
  horizonY: number;
  y: number;
  depth: number;
  scale: number;
}): Lens {
  const { centreX, horizonY, y, depth, scale } = target;
  return { centreX, horizonY, height: (y - horizonY) / scale, focal: scale * depth };
}

/** Distance north of the camera of the ground on a screen row. Infinite at or above the horizon. */
export function depthOfRow(lens: Lens, row: number): number {
  return row > lens.horizonY ? (lens.height * lens.focal) / (row - lens.horizonY) : Infinity;
}

export function scaleAtDepth(lens: Lens, depth: number): number {
  return lens.focal / depth;
}

/** Screen position of a point on the ground, or null if it is not in front of the camera. */
export function toScreen(lens: Lens, camera: Camera, ground: Point): ScreenPoint | null {
  const depth = camera.y - ground.y;
  if (depth <= 0) return null;
  const scale = scaleAtDepth(lens, depth);
  return {
    x: lens.centreX + (ground.x - camera.x) * scale,
    y: lens.horizonY + lens.height * scale,
    scale,
  };
}

/** Ground under a screen position, or null at or above the horizon. */
export function toGround(lens: Lens, camera: Camera, screen: Point): Point | null {
  const depth = depthOfRow(lens, screen.y);
  if (depth === Infinity) return null;
  return {
    x: camera.x + (screen.x - lens.centreX) / scaleAtDepth(lens, depth),
    y: camera.y - depth,
  };
}

/** Where a point is for someone looking one way: how far in front, and how far to the right. */
export interface Sighting {
  depth: number;
  across: number;
}

/** Which way is forwards on the ground for each way of facing. Right is a quarter turn on. */
export const FORWARDS: Readonly<Record<Direction, Point>> = {
  north: { x: 0, y: -1 },
  east: { x: 1, y: 0 },
  south: { x: 0, y: 1 },
  west: { x: -1, y: 0 },
};

export function sightingOf(eye: Camera, facing: Direction, ground: Point): Sighting {
  const { x: forwardX, y: forwardY } = FORWARDS[facing];
  const dx = ground.x - eye.x;
  const dy = ground.y - eye.y;
  return { depth: dx * forwardX + dy * forwardY, across: dy * forwardX - dx * forwardY };
}
