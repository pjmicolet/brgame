import { actionCost, checkAction, collapse, neighbour, slowestCost } from './actions.ts';
import { assert } from './assert.ts';
import { strainOfTry } from './break-in.ts';
import { clockAt, hoursToTicks, startOfDay } from './clock.ts';
import { isExhausted } from './condition.ts';
import { CONFIG } from './config.ts';
import { neighbours, SIZE, tilesWhere, toPosition } from './grid.ts';
import { isInActiveZone, isInAnnouncedZone } from './in-zone.ts';
import { isLarge } from './large-places.ts';
import { distance, isWalkable, quadrantAt, terrainAt } from './map.ts';
import { isOnePiece, middleOf } from './regions.ts';
import { createRng, nextFloat, nextInt, RNG_STREAM } from './rng.ts';
import type { Action, Contestant, GameState, IslandMap, Position, Site } from './types.ts';

const quadrantId = ({ x, y }: Position): number => y * CONFIG.map.quadrants + x;

const quadrantPosition = (id: number): Position => ({
  x: id % CONFIG.map.quadrants,
  y: Math.floor(id / CONFIG.map.quadrants),
});

/**
 * Whether a kill zone would kill this contestant if they started this action now. It covers zones
 * that activate at a dawn during the action, or at the very moment it ends, and stepping into a
 * zone. It also covers collapsing from exhaustion right after the action and sleeping through the
 * dawn, judged by current health. False for an action that would be rejected.
 */
export function wouldDieInZone(state: GameState, contestant: Contestant, action: Action): boolean {
  if (contestant.collar !== 'live' || checkAction(state, contestant, action) !== null) return false;
  const { position } = contestant;
  const nextDawn = startOfDay(clockAt(state.time).day + 1);
  const cost = actionCost(contestant, action);
  const endsAt = state.time + cost;
  const crossesDawn = endsAt >= nextDawn;
  if (crossesDawn && isInAnnouncedZone(state, position)) return true;

  const end = action.type === 'move' ? (neighbour(position, action.direction) ?? position) : position;
  if (crossesDawn) return isInAnnouncedZone(state, end);
  if (isInActiveZone(state, end)) return true;

  // Resting is not tiring.
  const strain = action.type === 'open-door' ? strainOfTry(action) : 0;
  const fatigue = contestant.fatigue + (action.type === 'rest' ? 0 : cost + strain);
  const after = { ...contestant, fatigue };
  if (action.type === 'sleep' || !isExhausted(after)) return false;
  const wakesAt = collapse(after, endsAt).activity?.endsAt ?? endsAt;
  return wakesAt >= nextDawn && isInAnnouncedZone(state, end);
}

/** Quadrants with at least one walkable tile. Only these can become kill zones. */
export function landQuadrants(map: IslandMap): Position[] {
  return landQuadrantIds(walkableTiles(map)).map(quadrantPosition);
}

const walkableByMap = new WeakMap<IslandMap, readonly number[]>();

function walkableTiles(map: IslandMap): readonly number[] {
  const known = walkableByMap.get(map);
  if (known) return known;
  const tiles = tilesWhere((tile) => isWalkable(terrainAt(map, toPosition(tile))));
  walkableByMap.set(map, tiles);
  return tiles;
}

const QUADRANT_OF_TILE = Uint8Array.from({ length: SIZE * SIZE }, (_, tile) =>
  quadrantId(quadrantAt(toPosition(tile))),
);

export const quadrantOfTile = (tile: number): number => QUADRANT_OF_TILE[tile] as number;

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

/** Quadrants that are closed every day from day 2: the one with the base. */
export function permanentZones(sites: readonly Site[]): Position[] {
  return sites.filter(({ kind }) => kind === 'base').map(({ position }) => quadrantAt(position));
}

/** Quadrants that may not close on a day: those with a large place, during the first days. */
export function sparedZones(sites: readonly Site[], day: number): Position[] {
  if (day > CONFIG.zones.largePlaceOpenDays) return [];
  return sites.filter(({ kind }) => isLarge(kind)).map(({ position }) => quadrantAt(position));
}

type IslandOfRun = Pick<GameState, 'seed' | 'map' | 'sites'>;

/** What the land closes in on: one of the land areas nearest to the middle of the island, which never closes. */
export function lastArea({ seed, map, sites }: IslandOfRun): Position {
  const walkable = walkableTiles(map);
  const middle = quadrantAt(middleOf(walkable));
  const always = permanentZones(sites).map(quadrantId);
  const choices = landQuadrantIds(walkable)
    .filter((id) => !always.includes(id))
    .map(quadrantPosition)
    .sort((a, b) => distance(a, middle) - distance(b, middle))
    .slice(0, CONFIG.zones.lastAreaChoices);
  const chosen = choices[nextInt(createRng(seed, RNG_STREAM.lastArea), choices.length)];
  assert(chosen !== undefined, 'No land is left to close in on');
  return chosen;
}

/** All land but the last area, in the order in which this run would like to close it: roughly from the outside in. */
function closingOrder(seed: number, land: readonly number[], last: Position): number[] {
  const rng = createRng(seed, RNG_STREAM.closingOrder);
  const { wobbleAreas, strayPercent } = CONFIG.zones.pull;
  const gaps = land.map((id) => distance(quadrantPosition(id), last));
  const furthest = Math.max(...gaps);
  const ranks = new Map<number, number>();
  land.forEach((id, i) => {
    const isStray = nextInt(rng, 100) < strayPercent;
    const chance = nextFloat(rng);
    ranks.set(id, isStray ? chance * furthest : (gaps[i] as number) + chance * wobbleAreas);
  });
  const rankOf = (id: number) => ranks.get(id) as number;
  return land.filter((id) => id !== quadrantId(last)).sort((a, b) => rankOf(b) - rankOf(a));
}

/**
 * The kill zones for `day`, given those active on the day before, which stay closed. The permanent
 * ones are always included and count towards the target. Spared ones are not added.
 *
 * Areas close one by one, leaving out any that would trap someone or split the open land. A piece
 * that is cut off could never close without trapping whoever is there, so the land stays whole from
 * the first day on. Closing nothing new traps nobody, and nor do the permanent ones: the island is
 * generated that way. So this always ends with a valid set, though it may miss the target.
 */
export function drawZones(island: IslandOfRun, active: readonly Position[], day: number): Position[] {
  if (day < 2 || day > CONFIG.run.days) return [];
  const { seed, map, sites } = island;
  const walkable = walkableTiles(map);
  const land = landQuadrantIds(walkable);
  const target = targetCount(land.length, day);
  const closed = new Set([...active, ...permanentZones(sites)].map(quadrantId));
  const open = new Set(sparedZones(sites, day).map(quadrantId));
  const order = closingOrder(seed, land, lastArea(island)).filter((id) => !open.has(id));

  const canEscape = escapeCheck(walkable, new Set(active.map(quadrantId)));
  const canClose = (id: number): boolean => {
    const closing = new Set(closed).add(id);
    return isOnePiece(walkable.filter((tile) => !closing.has(quadrantOfTile(tile)))) && canEscape(closing);
  };
  while (closed.size < target) {
    // From the start each time: an area that would have split the land may be free to close by now.
    const next = order.find((id) => !closed.has(id) && canClose(id));
    if (next === undefined) break;
    closed.add(next);
  }
  return toQuadrants([...closed]);
}

/** In reading order, so the order of closing does not matter to anyone using the list. */
const toQuadrants = (ids: number[]): Position[] => ids.sort((a, b) => a - b).map(quadrantPosition);

/** Build a test for whether quadrants can close the next day without trapping anyone. */
export function escapeCheck(
  walkable: readonly number[],
  active: ReadonlySet<number>,
): (closing: ReadonlySet<number>) => boolean {
  const openToday = walkable.filter((tile) => !active.has(quadrantOfTile(tile)));
  const isOpen = new Uint8Array(SIZE * SIZE);
  for (const tile of openToday) isOpen[tile] = 1;
  const steps = escapeSteps();

  return (closing) => {
    // Walk outwards from all of tomorrow's safe land at once. Paths work the same both ways.
    let edge = openToday.filter((tile) => !closing.has(quadrantOfTile(tile)));
    let reached = edge.length;
    const isLeft = isOpen.slice();
    for (const tile of edge) isLeft[tile] = 0;
    for (let step = 0; step < steps && edge.length > 0; step++) {
      const next: number[] = [];
      for (const tile of edge) {
        for (const beside of neighbours(tile)) {
          if (isLeft[beside] === 0) continue;
          isLeft[beside] = 0;
          next.push(beside);
        }
      }
      reached += next.length;
      edge = next;
    }
    return reached === openToday.length;
  };
}
