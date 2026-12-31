import { actionCost, checkAction, collapse, neighbour, slowestCost } from './actions.ts';
import { strainOfTry } from './break-in.ts';
import { clockAt, hoursToTicks, startOfDay } from './clock.ts';
import { isExhausted } from './condition.ts';
import { CONFIG } from './config.ts';
import { neighbours, SIZE, tilesWhere, toPosition } from './grid.ts';
import { isLarge } from './large-places.ts';
import { isWalkable, quadrantAt, terrainAt } from './map.ts';
import { shuffle, type Rng } from './rng.ts';
import type { Action, Contestant, GameState, IslandMap, Position, Site } from './types.ts';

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

/**
 * Draw the kill zones for `day`, given the zones active on the day before. The permanent ones are
 * always included and count towards the target. Those in `spared` stay open. From every tile that is
 * safe the day before, land that is safe on `day` stays in reach without crossing an active zone.
 *
 * Whole draws are tried first, so every valid set is equally likely. If they all fail, the last
 * one is built up quadrant by quadrant, leaving out any that would trap someone. Closing only the
 * permanent ones traps nobody: the island is generated that way for day 2, and from then on they
 * are closed already. So this always ends with a valid set, though it may miss the target.
 */
export function drawZones(
  rng: Rng,
  map: IslandMap,
  active: readonly Position[],
  day: number,
  permanent: readonly Position[] = [],
  spared: readonly Position[] = [],
): Position[] {
  if (day < 2 || day > CONFIG.run.days) return [];
  const walkable = walkableTiles(map);
  const land = landQuadrantIds(walkable);
  const always = permanent.map(quadrantId);
  const others = land.filter((id) => !always.includes(id));
  const open = new Set(spared.map(quadrantId));
  const target = Math.max(always.length, targetCount(land.length, day));

  const canEscape = escapeCheck(walkable, new Set(active.map(quadrantId)));
  for (let attempt = 0; attempt < CONFIG.zones.drawAttempts; attempt++) {
    shuffle(rng, others);
    const drawn = [...always, ...others.filter((id) => !open.has(id)).slice(0, target - always.length)];
    if (canEscape(new Set(drawn))) return toQuadrants(drawn);
  }

  const closed = new Set(always);
  for (const id of others) {
    if (closed.size === target) break;
    if (open.has(id)) continue;
    closed.add(id);
    if (!canEscape(closed)) closed.delete(id);
  }
  return toQuadrants([...closed]);
}

/** In reading order, so the order of the draw does not matter to anyone using the list. */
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
