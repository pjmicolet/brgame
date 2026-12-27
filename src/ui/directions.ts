import { CONFIG, type Direction, type Position } from '../sim/index.ts';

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

/** The way someone faces after some quarter turns to the right. */
export function turned(from: Direction, quarters: number): Direction {
  const { length } = DIRECTIONS;
  const index = DIRECTIONS.indexOf(from) + quarters;
  return DIRECTIONS[((index % length) + length) % length] as Direction;
}

/** The way to face to have a place in view. */
export function facingTowards(from: Position, to: Position): Direction {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  if (Math.abs(dx) > Math.abs(dy)) return dx > 0 ? 'east' : 'west';
  return dy > 0 ? 'south' : 'north';
}

/** Move a map cursor by one tile, or by a whole area, staying on the map. */
export function moveCursor(from: Position, direction: Direction, byArea: boolean): Position {
  const { quadrants, quadrantTiles } = CONFIG.map;
  const last = quadrants * quadrantTiles - 1;
  const onMap = (value: number) => Math.min(last, Math.max(0, value));
  let to = from;
  for (let i = byArea ? quadrantTiles : 1; i > 0; i--) to = nextTile(to, direction);
  return { x: onMap(to.x), y: onMap(to.y) };
}
