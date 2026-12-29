import { describe, expect, it } from 'vitest';
import { createGame, type GameState, type Position } from '../../src/sim/index.ts';
import { neighbours, SIZE, toPosition } from '../../src/sim/grid.ts';
import { isWalkable, quadrantAt, terrainAt } from '../../src/sim/map.ts';
import { explore, nearest, type Reach } from '../../src/sim/paths.ts';
import { endOf } from '../../src/sim/npc/tiles.ts';
import { playerOf } from './helpers.ts';

const SEEDS = [1, 2, 3, 4, 5];
const STEPS = 30;

interface Place {
  state: GameState;
  from: Position;
  closed: Position[];
}

/** The start of a run, with the area east of the player closed. */
function placeFor(seed: number): Place {
  const state = createGame(seed);
  const from = playerOf(state).position;
  const { x, y } = quadrantAt(from);
  return { state, from, closed: [{ x: x + 1, y }] };
}

const search = ({ state, from, closed }: Place, steps = STEPS): Reach => explore(state.map, from, closed, steps);

const tilesOf = (reach: Reach): Position[] => Array.from({ length: reach.size }, (_, i) => reach.tile(i));

/** What a search should find, worked out ring by ring. */
function ringsAround({ state, from, closed }: Place): Position[][] {
  const isOpen = (tile: Position) => {
    const { x, y } = quadrantAt(tile);
    return isWalkable(terrainAt(state.map, tile)) && !closed.some((one) => one.x === x && one.y === y);
  };
  const start = from.y * SIZE + from.x;
  const seen = new Set([start]);
  const rings = [[start]];
  for (let step = 1; step <= STEPS; step++) {
    const ring: number[] = [];
    for (const tile of (rings[step - 1] as number[]).flatMap(neighbours)) {
      if (seen.has(tile) || !isOpen(toPosition(tile))) continue;
      seen.add(tile);
      ring.push(tile);
    }
    rings.push(ring);
  }
  return rings.map((ring) => ring.map(toPosition));
}

describe.each(SEEDS)('exploring island %i', (seed) => {
  const place = placeFor(seed);

  it('finds every open tile within the steps, nearest first', () => {
    const reach = search(place);
    const rings = ringsAround(place);
    expect(tilesOf(reach)).toEqual(rings.flat());
    const steps = rings.flatMap((ring, step) => ring.map(() => step));
    expect(steps.map((_, i) => reach.steps(i))).toEqual(steps);
  });

  it('gives a route of as many steps as the tile is away', () => {
    const reach = search(place);
    tilesOf(reach).forEach((tile, i) => {
      const route = reach.routeTo(i);
      expect(route).toHaveLength(reach.steps(i));
      expect(endOf(place.from, route)).toEqual(tile);
    });
  });

  it('gives the same answers in whatever order it is asked', () => {
    const whole = search(place);
    const tiles = tilesOf(whole);
    const [near, far] = [Math.floor(tiles.length / 3), tiles.length - 1];
    const asked = search(place);
    expect(asked.includes(tiles[near] as Position)).toBe(true);
    expect(asked.routeTo(near)).toBe(whole.routeTo(near));
    expect(asked.includes(tiles[far] as Position)).toBe(true);
    expect(asked.routeTo(far)).toBe(whole.routeTo(far));
    expect(tilesOf(asked)).toEqual(tiles);
  });

  it('keeps two searches apart', () => {
    const other = { ...place, from: search(place).tile(5), closed: [] };
    const [one, two] = [search(place), search(other)];
    for (let i = 0; one.has(i) || two.has(i); i++);
    expect(tilesOf(one)).toEqual(tilesOf(search(place)));
    expect(tilesOf(two)).toEqual(tilesOf(search(other)));
  });
});

describe('the edges of a search', () => {
  const place = placeFor(1);

  it('has the start alone within no steps', () => {
    expect(tilesOf(search(place, 0))).toEqual([place.from]);
  });

  it('includes a tile at the last step, but not one step further', () => {
    const reach = search(place);
    const last = reach.tile(reach.size - 1);
    expect(reach.steps(reach.size - 1)).toBe(STEPS);
    expect(search(place, STEPS).includes(last)).toBe(true);
    expect(search(place, STEPS - 1).includes(last)).toBe(false);
  });

  it('has an index up to its size', () => {
    const { size } = search(place);
    expect(search(place).has(size - 1)).toBe(true);
    expect(search(place).has(size)).toBe(false);
    expect(() => search(place).tile(size)).toThrow();
  });

  it('is not affected by later changes to the closed areas', () => {
    const closed = [...place.closed];
    const reach = search({ ...place, closed });
    closed.length = 0;
    expect(tilesOf(reach)).toEqual(tilesOf(search(place)));
  });

  it('finds the first tile that passes, or -1', () => {
    const reach = search(place);
    expect(nearest(reach, () => true)).toBe(0);
    expect(nearest(reach, (tile) => tile.x !== place.from.x || tile.y !== place.from.y)).toBe(1);
    expect(nearest(reach, () => false)).toBe(-1);
  });
});
