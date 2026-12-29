import type { Direction } from '../../sim/index.ts';
import { DIRECTIONS } from '../directions.ts';
import type { Box } from '../screen.ts';
import { spotKey, type Building, type Stance } from './grid.ts';

/** A plan of the building that fills in, in the green of the island map. */

const COLOURS = { black: '#020c06', grid: '#062010', floor: '#0c4420', corridor: '#146030', wall: '#48e070', door: '#78f8a0', gap: '#020c06', stairs: '#78f8a0', player: '#f8f8f8' } as const;
/** Pixels from one tile to the next. Walls are shared, and one pixel thick. */
const CELL = 6;

/** Points north. */
const ARROW = ['..#..', '.###.', '#####', '.....', '.....'];
const quarterTurned = (rows: readonly string[]): string[] =>
  rows.map((_, y) => rows.map((_, x) => rows[rows.length - 1 - x]?.[y]).join(''));
const ARROWS = DIRECTIONS.reduce<string[][]>((all, _, i) => [...all, i === 0 ? ARROW : quarterTurned(all[i - 1] as string[])], []);

export function drawFloorMap(context: CanvasRenderingContext2D, box: Box, building: Building, seen: ReadonlySet<string>, player: Stance): void {
  const fill = (x: number, y: number, width: number, height: number, colour: string) => {
    context.fillStyle = colour;
    context.fillRect(x, y, width, height);
  };
  const rows = building.plan.levels[player.level] ?? [];
  const [across, down] = [Math.max(...rows.map((row) => row.length)), rows.length];
  const left = box.left + ((box.width - across * CELL - 1) >> 1);
  const top = box.top + ((box.height - down * CELL - 1) >> 1);
  fill(box.left, box.top, box.width, box.height, COLOURS.black);
  for (let x = left % CELL; x < box.width; x += CELL) if (x > 0) fill(box.left + x, box.top, 1, box.height, COLOURS.grid);
  for (let y = 5; y < box.height; y += CELL) fill(box.left, box.top + y, box.width, 1, COLOURS.grid);

  const known = building.spots().filter((spot) => spot.level === player.level && seen.has(spotKey(spot)));
  for (const spot of known) {
    const isCorridor = building.roomAt(spot)?.endsWith('corridor');
    const [x, y] = [left + spot.x * CELL, top + spot.y * CELL];
    fill(x, y, CELL + 1, CELL + 1, isCorridor ? COLOURS.corridor : COLOURS.floor);
  }
  for (const spot of known) {
    const [x, y] = [left + spot.x * CELL, top + spot.y * CELL];
    for (const side of DIRECTIONS) {
      const edge = building.edgeAt(spot, side);
      if (edge === 'none') continue;
      const [ex, ey] = [side === 'east' ? x + CELL : x, side === 'south' ? y + CELL : y];
      const isUpright = side === 'east' || side === 'west';
      const line = (from: number, length: number, colour: string) =>
        isUpright ? fill(ex, ey + from, 1, length, colour) : fill(ex + from, ey, length, 1, colour);
      line(0, CELL + 1, COLOURS.wall);
      if (edge === 'wall') continue;
      if (edge.kind === 'opening') line(1, CELL - 1, COLOURS.gap);
      else markDoor(fill, ex, ey, side, edge.kind === 'stairs');
    }
  }

  const [x, y] = [left + player.x * CELL + 1, top + player.y * CELL + 1];
  fill(x, y, CELL - 1, CELL - 1, COLOURS.black);
  ARROWS[DIRECTIONS.indexOf(player.facing)]?.forEach((row, dy) =>
    [...row].forEach((dot, dx) => dot === '#' && fill(x + dx, y + dy, 1, 1, COLOURS.player)),
  );
}

/** A door is a block across the wall, and stairs are lines in front of it. */
function markDoor(fill: (x: number, y: number, w: number, h: number, colour: string) => void, x: number, y: number, side: Direction, isStairs: boolean): void {
  const isUpright = side === 'east' || side === 'west';
  if (isStairs) {
    const into = side === 'east' || side === 'south' ? -1 : 1;
    for (const step of [0, 2, 4]) {
      if (isUpright) fill(x + step * into, y + 1, 1, CELL - 1, COLOURS.stairs);
      else fill(x + 1, y + step * into, CELL - 1, 1, COLOURS.stairs);
    }
    return;
  }
  if (isUpright) fill(x - 1, y + 2, 3, 3, COLOURS.door);
  else fill(x + 2, y - 1, 3, 3, COLOURS.door);
}
