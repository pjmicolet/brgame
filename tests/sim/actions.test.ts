import { describe, expect, it } from 'vitest';
import {
  actionCost,
  clockAt,
  CONFIG,
  isWalkable,
  previewRest,
  step,
  terrainAt,
  type Action,
  type Direction,
  type GameState,
  type Position,
} from '../../src/sim/index.ts';
import { accept, deepFreeze, patchContestant, playerOf, soloGame, WELL_FED } from './helpers.ts';

const HOUR = 3600;
const STEP = 450;
const OFFSETS: Record<Direction, Position> = {
  north: { x: 0, y: -1 },
  east: { x: 1, y: 0 },
  south: { x: 0, y: 1 },
  west: { x: -1, y: 0 },
};
const DIRECTIONS = Object.keys(OFFSETS) as Direction[];
/** Anywhere but the base, which cannot be searched. */
const elsewhere = soloGame(42).sites[0]?.position as Position;
const game = deepFreeze(patchContestant(soloGame(42), 0, { items: [], position: elsewhere }));

const patch = (changes: Parameters<typeof patchContestant>[2], state: GameState = game) =>
  deepFreeze(patchContestant(state, state.playerId, changes));

const beside = ({ x, y }: Position, direction: Direction): Position => ({
  x: x + OFFSETS[direction].x,
  y: y + OFFSETS[direction].y,
});

/** A walkable tile where the terrain on one side passes the test. */
function tileBeside(direction: Direction, test: (at: Position) => boolean): Position {
  for (let y = 0; y < game.map.height; y++) {
    for (let x = 0; x < game.map.width; x++) {
      const here = { x, y };
      if (isWalkable(terrainAt(game.map, here)) && test(beside(here, direction))) return here;
    }
  }
  throw new Error('No such tile');
}

const canWalk = (at: Position) => isWalkable(terrainAt(game.map, at));

describe('costs at full health', () => {
  it.each<[Action, number]>([
    [{ type: 'move', direction: 'north' }, HOUR / 8],
    [{ type: 'scan' }, 0],
    [{ type: 'rest' }, HOUR],
    [{ type: 'sleep', hours: 1 }, HOUR],
    [{ type: 'sleep', hours: 8 }, 8 * HOUR],
  ])('%j takes %i ticks', (action, cost) => {
    expect(actionCost(playerOf(game), action)).toBe(cost);
  });

  it('walks exactly 8 tiles in an hour', () => {
    let state = patch({ position: tileBeside('east', canWalk) });
    for (let i = 0; i < 8; i++) {
      state = accept(step(state, { type: 'move', direction: i % 2 === 0 ? 'east' : 'west' }));
    }
    expect(state.time).toBe(HOUR);
  });
});

describe('injury slowdown', () => {
  const stepAt = (health: number, maxHealth = 100) =>
    actionCost({ ...playerOf(game), health, maxHealth }, { type: 'move', direction: 'north' });

  it.each([
    [100, STEP],
    [99, STEP + 5],
    [55, STEP * 1.5],
    [11, STEP * 2 - 5],
    [10, STEP * 2],
    [1, STEP * 2],
  ])('at %i health a step takes %i ticks', (health, cost) => {
    expect(stepAt(health)).toBe(cost);
  });

  it('never drops, never jumps and stays whole as health falls', () => {
    for (const maxHealth of [70, 100, 130]) {
      for (let health = maxHealth; health > 1; health--) {
        const change = stepAt(health - 1, maxHealth) - stepAt(health, maxHealth);
        expect(Number.isInteger(stepAt(health, maxHealth))).toBe(true);
        expect(change).toBeGreaterThanOrEqual(0);
        expect(change).toBeLessThanOrEqual(10);
      }
    }
  });

  it('depends on the share of health left, not the amount', () => {
    expect(stepAt(70, 70)).toBe(STEP);
    expect(stepAt(65, 130)).toBe(stepAt(50, 100));
  });

  it.each<Action>([{ type: 'rest' }, { type: 'sleep', hours: 1 }])(
    'doubles %j at very low health',
    (action) => {
      expect(accept(step(patch({ health: 10 }), action)).time).toBe(2 * HOUR);
    },
  );
});

describe('move', () => {
  it.each(DIRECTIONS)('walks one tile %s', (direction) => {
    const from = tileBeside(direction, canWalk);
    const result = step(patch({ position: from }), { type: 'move', direction });
    const to = beside(from, direction);
    expect(playerOf(accept(result)).position).toEqual(to);
    expect(result).toMatchObject({ events: [{ type: 'moved', contestantId: 0, from, to }] });
  });

  it.each(['sea', 'mountain'] as const)('is blocked by %s without cost', (terrain) => {
    const position = tileBeside('north', (at) => terrainAt(game.map, at) === terrain);
    const state = patch({ position });
    const result = step(state, { type: 'move', direction: 'north' });
    expect(result).toMatchObject({ ok: false, reason: 'blocked' });
    expect(result.state).toBe(state);
  });
});

describe('rest', () => {
  it.each([
    [50, 55, null],
    [95, 100, null],
    [98, 100, null],
    [100, 100, 'full-health'],
  ] as const)('takes health from %i to %i, and says so if it cannot', (before, after, blockedBy) => {
    const state = patch({ health: before });
    const result = step(state, { type: 'rest' });
    expect(playerOf(accept(result)).health).toBe(after);
    const effect = { healed: after - before, blockedBy };
    expect(result).toMatchObject({ events: [{ type: 'rested', ...effect }] });
    expect(previewRest(playerOf(state), state.time)).toEqual(effect);
  });

  it('does nothing for someone starving, which counts from when it ends', () => {
    const cost = actionCost(playerOf(patch({ health: 50 })), { type: 'rest' });
    for (const [nourishedUntil, blockedBy] of [[cost + 1, null], [cost, 'starving'], [0, 'starving']] as const) {
      const state = patch({ health: 50, nourishedUntil });
      const preview = previewRest(playerOf(state), state.time);
      expect(preview).toEqual({ healed: blockedBy ? 0 : CONFIG.rest.healing, blockedBy });
      const result = step(state, { type: 'rest' });
      expect(result.ok && result.events).toContainEqual({ type: 'rested', contestantId: 0, ...preview });
    }
  });

  it('does not add to tiredness, however long it takes', () => {
    for (const health of [100, 10]) {
      expect(playerOf(accept(step(patch({ health, fatigue: 5 * HOUR }), { type: 'rest' }))).fatigue).toBe(5 * HOUR);
    }
  });
});

describe('sleep and fatigue', () => {
  it('builds up fatigue with the time spent awake', () => {
    const position = tileBeside('east', canWalk);
    const walk: Action = { type: 'move', direction: 'east' };
    expect(playerOf(accept(step(patch({ position }), walk))).fatigue).toBe(STEP);
    expect(playerOf(accept(step(patch({ position, health: 10 }), walk))).fatigue).toBe(2 * STEP);
  });

  it('makes up for 16 hours awake with 8 hours of sleep', () => {
    const slept = accept(step(patch({ fatigue: 16 * HOUR }), { type: 'sleep', hours: 8 }));
    expect(playerOf(slept).fatigue).toBe(0);
    const partly = accept(step(patch({ fatigue: 16 * HOUR }), { type: 'sleep', hours: 3 }));
    expect(playerOf(partly).fatigue).toBe(10 * HOUR);
    const over = accept(step(patch({ fatigue: HOUR }), { type: 'sleep', hours: 8 }));
    expect(playerOf(over).fatigue).toBe(0);
  });
});

describe('a longer run', () => {
  it('rolls over days on the shared clock', () => {
    let state = patch({ collar: 'disarmed', ...WELL_FED });
    for (let day = 1; day <= 7; day++) {
      expect(clockAt(state.time)).toMatchObject({ day, hour: 6, minute: 0, second: 0 });
      for (let hour = 0; hour < 16; hour++) state = accept(step(state, { type: 'rest' }));
      expect(clockAt(state.time)).toMatchObject({ day, hour: 22, isNight: true });
      state = accept(step(state, { type: 'sleep', hours: 8 }));
    }
    expect(clockAt(state.time).day).toBe(8);
  });
});
