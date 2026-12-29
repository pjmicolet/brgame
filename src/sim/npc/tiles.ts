import { quadrantAt } from '../map.ts';
import type { Position } from '../types.ts';

export const isIn = (zones: readonly Position[], position: Position): boolean => {
  const { x, y } = quadrantAt(position);
  return zones.some((zone) => zone.x === x && zone.y === y);
};

export const step = ({ x, y }: Position, letter: string): Position => ({
  x: x + (letter === 'e' ? 1 : letter === 'w' ? -1 : 0),
  y: y + (letter === 's' ? 1 : letter === 'n' ? -1 : 0),
});

export const endOf = (from: Position, route: string): Position => [...route].reduce(step, from);

/** Between tiles that share an edge. */
export function letterTowards(from: Position, to: Position): string {
  if (to.x !== from.x) return to.x > from.x ? 'e' : 'w';
  return to.y > from.y ? 's' : 'n';
}
