import { boxOf, drawInWindow, type Placement } from './firstPerson.ts';
import type { Palette } from './palette.ts';
import { WINDOW, type Box } from './screen.ts';
import type { Sprite } from './sprites.ts';

/**
 * Things to look at and point to in the first-person window, over any background. This says only
 * where they are and which one is under a point. What they are, and what happens, is up to others.
 */

/** Where something is, in words that do not depend on the size of the window. */
export interface Spot {
  side: 'left' | 'middle' | 'right';
  distance: 'near' | 'far';
  /** On the floor, or hung at eye height. */
  surface: 'floor' | 'wall';
}

export interface SceneObject {
  id: number;
  /** Shown when it is pointed at. */
  label: string;
  sprite: Sprite;
  /** Real size, in ground pixels. */
  width: number;
  height: number;
  spot: Spot;
}

const DEPTHS = { near: 36, far: 64 } as const;
/** Share of the way from the middle of the view to its edge. */
const SIDES = { left: -0.62, middle: 0, right: 0.62 } as const;
const EYE_HEIGHT = 13;

function placementOf({ spot, width, height }: SceneObject): Placement {
  const depth = DEPTHS[spot.distance];
  // Half the view is as wide as it is deep.
  const across = SIDES[spot.side] * depth;
  const above = spot.surface === 'wall' ? EYE_HEIGHT - height / 2 : 0;
  return { depth, across, above, width, height };
}

/** Where on the screen an object is, for drawing around it or putting a label on it. */
export const boxOfObject = (object: SceneObject): Box => boxOf(placementOf(object));

/** From the back to the front. */
const inOrder = (objects: readonly SceneObject[]): SceneObject[] =>
  [...objects].sort((a, b) => DEPTHS[b.spot.distance] - DEPTHS[a.spot.distance]);

export function drawObjects(
  target: Uint32Array,
  objects: readonly SceneObject[],
  palette: Palette,
): void {
  for (const object of inOrder(objects)) {
    drawInWindow(target, object.sprite, boxOfObject(object), palette, DEPTHS[object.spot.distance]);
  }
}

/** The object in front at a game pixel, if there is one. See `toGamePixel` for the mouse. */
export function objectAt(
  objects: readonly SceneObject[],
  { x, y }: { x: number; y: number },
): SceneObject | null {
  if (!isInside(WINDOW, x, y)) return null;
  return inOrder(objects).findLast((object) => isInside(boxOfObject(object), x, y)) ?? null;
}

const isInside = ({ left, top, width, height }: Box, x: number, y: number): boolean =>
  x >= left && x < left + width && y >= top && y < top + height;
