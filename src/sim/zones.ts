import { slowestCost } from './actions.ts';
import { hoursToTicks } from './clock.ts';
import { CONFIG } from './config.ts';
import { neighbours, tilesWhere, toPosition } from './island.ts';
import { isWalkable, quadrantAt, terrainAt } from './map.ts';
import { shuffle, type Rng } from './rng.ts';
import type { GameState, IslandMap, Position } from './types.ts';

const quadrantId = ({ x, y }: Position): number => y * CONFIG.map.quadrants + x;

const quadrantPosition = (id: number): Position => ({
  x: id % CONFIG.map.quadrants,
  y: Math.floor(id / CONFIG.map.quadrants),
});

/** Whether a tile is in a kill zone that is active now. */
export function isInActiveZone(state: GameState, position: Position): boolean {
  return isInside(state.zones.active, position);
}

/** Whether a tile is in a kill zone that becomes active at the next dawn. */
export function isInAnnouncedZone(state: GameState, position: Position): boolean {
  return isInside(state.zones.announced, position);
}

function isInside(zones: readonly Position[], position: Position): boolean {
  const id = quadrantId(quadrantAt(position));
  return zones.some((quadrant) => quadrantId(quadrant) === id);
}

/** Quadrants with at least one walkable tile. Only these can become kill zones. */
export function landQuadrants(map: IslandMap): Position[] {
  return landQuadrantIds(walkableTiles(map)).map(quadrantPosition);
}

const walkableTiles = (map: IslandMap): number[] =>
  tilesWhere((tile) => isWalkable(terrainAt(map, toPosition(tile))));

const quadrantOfTile = (tile: number): number => quadrantId(quadrantAt(toPosition(tile)));

const landQuadrantIds = (walkable: readonly number[]): number[] =>
  [...new Set(walkable.map(quadrantOfTile))].sort((a, b) => a - b);

/** How many quadrants should close on a day, before checking that everyone can get out. */
export function targetZoneCount(map: IslandMap, day: number): number {
  return targetCount(landQuadrants(map).length, day);
}

function targetCount(land: number, day: number): number {
  const percent = CONFIG.zones.closedPercentByDay[day - 1] ?? 0;
  return Math.round((land * percent) / 100);
}

/**
 * Tiles anyone can count on walking before the next dawn: at the slowest speed, after setting
 * aside a long sleep, which injury slows down as well. The same time covers a collapse. The last
 * step must end before dawn, since zones activate before activities that end at that moment.
 */
function escapeSteps(): number {
  const day = hoursToTicks(CONFIG.time.hoursPerDay);
  const sleep = slowestCost({ type: 'sleep', hours: CONFIG.zones.escapeSleepHours });
  return Math.ceil((day - sleep) / slowestCost({ type: 'move', direction: 'north' })) - 1;
}

/**
 * Draw the kill zones for `day`, given the zones active on the day before. From every tile that is
 * safe the day before, land that is safe on `day` stays in reach without crossing an active zone.
 *
 * Whole draws are tried first, so every valid set is equally likely. If they all fail, the last
 * one is built up quadrant by quadrant, leaving out any that would trap someone. Closing nothing
 * traps nobody, so this always ends with a valid set, though it may be smaller than the target.
 */
export function drawZones(
  rng: Rng,
  map: IslandMap,
  active: readonly Position[],
  day: number,
): Position[] {
  const walkable = walkableTiles(map);
  const land = landQuadrantIds(walkable);
  const target = targetCount(land.length, day);
  if (target === 0) return [];

  const canEscape = escapeCheck(walkable, new Set(active.map(quadrantId)));
  for (let attempt = 0; attempt < CONFIG.zones.drawAttempts; attempt++) {
    shuffle(rng, land);
    const drawn = land.slice(0, target);
    if (canEscape(new Set(drawn))) return toQuadrants(drawn);
  }

  const closed = new Set<number>();
  for (const id of land) {
    if (closed.size === target) break;
    closed.add(id);
    if (!canEscape(closed)) closed.delete(id);
  }
  return toQuadrants([...closed]);
}

/** In reading order, so the order of the draw does not matter to anyone using the list. */
const toQuadrants = (ids: number[]): Position[] => ids.sort((a, b) => a - b).map(quadrantPosition);

/** Build a test for whether a set of quadrants can close tomorrow without trapping anyone. */
function escapeCheck(
  walkable: readonly number[],
  active: ReadonlySet<number>,
): (closing: ReadonlySet<number>) => boolean {
  const openToday = walkable.filter((tile) => !active.has(quadrantOfTile(tile)));
  const quadrants = new Map(openToday.map((tile) => [tile, quadrantOfTile(tile)]));
  const steps = escapeSteps();

  return (closing) => {
    // Walk outwards from all of tomorrow's safe land at once. Paths work the same both ways.
    let edge = openToday.filter((tile) => !closing.has(quadrants.get(tile) as number));
    const reached = new Set(edge);
    for (let step = 0; step < steps && edge.length > 0; step++) {
      const next: number[] = [];
      for (const tile of edge) {
        for (const beside of neighbours(tile)) {
          if (!quadrants.has(beside) || reached.has(beside)) continue;
          reached.add(beside);
          next.push(beside);
        }
      }
      edge = next;
    }
    return reached.size === openToday.length;
  };
}
