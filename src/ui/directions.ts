import { CONFIG, nextTile, type Direction, type Position } from '../sim/index.ts';

export { DIRECTIONS, nextTile, turned } from '../sim/index.ts';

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
