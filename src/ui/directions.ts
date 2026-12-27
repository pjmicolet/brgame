import type { Direction, Position } from '../sim/index.ts';

export const DIRECTIONS: readonly Direction[] = ['north', 'east', 'south', 'west'];

/** The tile beside this one, whether or not it can be walked on. */
export function nextTile({ x, y }: Position, direction: Direction): Position {
  switch (direction) {
    case 'north':
      return { x, y: y - 1 };
    case 'east':
      return { x: x + 1, y };
    case 'south':
      return { x, y: y + 1 };
    case 'west':
      return { x: x - 1, y };
  }
}
