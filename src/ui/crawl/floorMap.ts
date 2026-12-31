import { spotKey, type Building, type Direction, type GridSpot as Spot, type GridStance as Stance, type PlanLink } from '../../sim/index.ts';
import { DIRECTIONS } from '../directions.ts';
import type { Box } from '../screen.ts';
import { drawTinyText } from '../tinyText.ts';

/** A small plan of the building that fills in, in the green of the island map. */

const COLOURS = { black: '#020c06', grid: '#062010', floor: '#0c4420', corridor: '#146030', wall: '#48e070', door: '#78f8a0', gap: '#020c06', stairs: '#78f8a0', exit: '#f0b030', locked: '#f86050', player: '#f8f8f8', soldier: '#88a8f8' } as const;
/** Pixels from one tile to the next. Walls are shared, and one pixel thick. */
const CELL = 4;

/** Points north. */
const ARROW = ['.#.', '###', '#.#'];
const quarterTurned = (rows: readonly string[]): string[] =>
  rows.map((_, y) => rows.map((_, x) => rows[rows.length - 1 - x]?.[y]).join(''));
const ARROWS = DIRECTIONS.reduce<string[][]>((all, _, i) => [...all, i === 0 ? ARROW : quarterTurned(all[i - 1] as string[])], []);

/** The size of the plan of a building, with every floor the same. */
export function planSize(building: Building): { width: number; height: number } {
  const rows = building.plan.levels.flat();
  const tall = Math.max(...building.plan.levels.map((level) => level.length));
  return { width: Math.max(...rows.map((row) => row.length)) * CELL + 3, height: tall * CELL + 3 };
}

/** `exits` are the tiles with a way out that the player knows of. `marks` are rooms where soldiers are seen. */
export function drawFloorMap(
  context: CanvasRenderingContext2D,
  box: Box,
  building: Building,
  seen: ReadonlySet<string>,
  player: Stance,
  exits: readonly (Spot & { side: Direction })[],
  locked: readonly PlanLink[],
  marks: readonly { roomKind: string; count: number }[] = [],
): void {
  const fill = (x: number, y: number, width: number, height: number, colour: string) => {
    context.fillStyle = colour;
    context.fillRect(x, y, width, height);
  };
  const [left, top] = [box.left + 1, box.top + 1];
  fill(box.left, box.top, box.width, box.height, COLOURS.black);

  // A room with soldiers in it shows, seen or not.
  const marked = marks.map(({ roomKind, count }) => {
    const spots = building.spots().filter((spot) => spot.level === player.level && building.roomAt(spot) === roomKind);
    for (const spot of spots) fill(left + spot.x * CELL, top + spot.y * CELL, CELL + 1, CELL + 1, COLOURS.grid);
    return { spots, count };
  });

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
      else if (edge.kind === 'door') line(1, CELL - 1, COLOURS.floor);
      // A door has a block across the gap, and stairs have lines.
      if (edge.kind === 'door') line(2, 1, COLOURS.door);
      // Locked, the whole way through is barred in red.
      if (locked.includes(edge)) line(1, CELL - 1, COLOURS.locked);
      if (edge.kind === 'stairs') line(1, CELL - 1, COLOURS.gap), line(2, 1, COLOURS.stairs);
    }
  }

  for (const exit of exits) {
    if (exit.level !== player.level) continue;
    const [x, y] = [left + exit.x * CELL, top + exit.y * CELL];
    const [ex, ey] = [exit.side === 'east' ? x + CELL - 1 : x, exit.side === 'south' ? y + CELL - 1 : y];
    const isUpright = exit.side === 'east' || exit.side === 'west';
    fill(ex, ey, isUpright ? 3 : CELL + 1, isUpright ? CELL + 1 : 3, COLOURS.exit);
  }

  for (const { spots, count } of marked) {
    if (spots.length === 0) continue;
    const middle = (values: number[]) => Math.round(((Math.min(...values) + Math.max(...values) + 1) * CELL) / 2);
    const x = left + middle(spots.map((spot) => spot.x));
    const y = top + middle(spots.map((spot) => spot.y));
    if (count === 1) fill(x - 1, y - 1, 4, 4, COLOURS.soldier);
    else {
      fill(x - 2, y - 3, 5, 7, COLOURS.soldier);
      drawTinyText(context, String(count), x - 1, y - 2, COLOURS.black);
    }
  }

  const [x, y] = [left + player.x * CELL + 1, top + player.y * CELL + 1];
  fill(x, y, CELL - 1, CELL - 1, COLOURS.black);
  ARROWS[DIRECTIONS.indexOf(player.facing)]?.forEach((row, dy) =>
    [...row].forEach((dot, dx) => dot === '#' && fill(x + dx, y + dy, 1, 1, COLOURS.player)),
  );
}
