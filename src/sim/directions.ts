import type { Direction, Position } from './types.ts';

export const DIRECTIONS: readonly Direction[] = ['north', 'east', 'south', 'west'];

export const isDirection = (value: unknown): value is Direction => DIRECTIONS.some((one) => one === value);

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

/** The way someone faces after some quarter turns to the right. */
export function turned(from: Direction, quarters: number): Direction {
  const { length } = DIRECTIONS;
  const index = DIRECTIONS.indexOf(from) + quarters;
  return DIRECTIONS[((index % length) + length) % length] as Direction;
}
