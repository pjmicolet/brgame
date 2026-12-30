import { CONFIG } from '../sim/index.ts';
import { TILE } from './screen.ts';

/** Side of a quadrant in ground pixels. */
const QUADRANT = CONFIG.map.quadrantTiles * TILE;

const isClosedAt = (closed: readonly boolean[], x: number, y: number): boolean => {
  const { quadrants } = CONFIG.map;
  const column = Math.floor(x / QUADRANT);
  const row = Math.floor(y / QUADRANT);
  const onMap = column >= 0 && column < quadrants && row >= 0 && row < quadrants;
  return onMap && closed[row * quadrants + column] === true;
};

/** Whether a closed zone lies within `reach` ground pixels of a point on a quadrant boundary. */
export const isBesideClosed = (closed: readonly boolean[], x: number, y: number, reach = 1): boolean =>
  isClosedAt(closed, x - reach, y - reach) ||
  isClosedAt(closed, x + reach, y - reach) ||
  isClosedAt(closed, x - reach, y + reach) ||
  isClosedAt(closed, x + reach, y + reach);

export const isNearBoundary = (value: number, reach: number): boolean => {
  const inside = value & (QUADRANT - 1);
  return inside < reach || inside >= QUADRANT - reach;
};
