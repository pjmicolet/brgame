import { describe, expect, it } from 'vitest';
import {
  actionCost,
  clockAt,
  CONFIG,
  createGame,
  isExhausted,
  isWalkable,
  step,
  terrainAt,
  type Action,
  type Direction,
  type GameState,
  type Position,
  type SiteKind,
} from '../../src/sim/index.ts';
import { accept, deepFreeze, patchContestant, playerOf } from './helpers.ts';

const HOUR = 3600;
const STEP = 450;
const OFFSETS: Record<Direction, Position> = {
  north: { x: 0, y: -1 },
  east: { x: 1, y: 0 },
  south: { x: 0, y: 1 },
  west: { x: -1, y: 0 },
};
const DIRECTIONS = Object.keys(OFFSETS) as Direction[];
const game = deepFreeze(createGame(42));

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
    [{ type: 'search' }, HOUR],
    [{ type: 'scan' }, HOUR],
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

  it.each<Action>([{ type: 'search' }, { type: 'scan' }, { type: 'rest' }, { type: 'sleep', hours: 1 }])(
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

describe('search', () => {
  const siteOf = (kind: SiteKind) => {
    const site = game.sites.find((s) => s.kind === kind);
    if (!site) throw new Error(`No ${kind}`);
    return site;
  };

  it.each<SiteKind>(['lot', 'cache', 'food'])('moves every item from a %s to the finder', (kind) => {
    const site = siteOf(kind);
    let state = patch({ position: site.position });
    let finds = 0;
    for (let i = 0; i < 20; i++) {
      const result = step(state, { type: 'search' });
      state = deepFreeze(accept(result));
      const event = result.ok ? result.events[0] : undefined;
      if (event?.type === 'searched' && event.found) finds++;
      expect(playerOf(state).items).toHaveLength(finds);
      expect(state.sites[site.id]?.items).toHaveLength(site.items.length - finds);
    }
    expect(playerOf(state).items).toEqual(site.items);
  });

  it('finds things about as often as configured', () => {
    const { id, position } = siteOf('cache');
    const plenty = Array.from({ length: 2000 }, () => ({ kind: 'weapon' as const }));
    let state = patch({ position });
    state = { ...state, sites: state.sites.map((s) => (s.id === id ? { ...s, items: plenty } : s)) };
    for (let i = 0; i < 1000; i++) {
      // Turn back the clock too, so the run does not end first.
      state = { ...patchContestant(accept(step(state, { type: 'search' })), 0, { fatigue: 0 }), time: 0 };
    }
    const rate = playerOf(state).items.length / 10;
    expect(Math.abs(rate - CONFIG.search.findPercent)).toBeLessThan(5);
  });

  it('finds nothing on ordinary ground, but still takes an hour', () => {
    const result = step(game, { type: 'search' });
    expect(result).toMatchObject({ events: [{ type: 'searched', found: null }] });
    expect(accept(result).time).toBe(HOUR);
  });
});

describe('rest', () => {
  it.each([
    [50, 55],
    [95, 100],
    [98, 100],
    [100, 100],
  ])('takes health from %i to %i', (before, after) => {
    const result = step(patch({ health: before }), { type: 'rest' });
    expect(playerOf(accept(result)).health).toBe(after);
    expect(result).toMatchObject({ events: [{ type: 'rested', healed: after - before }] });
  });
});

describe('sleep and fatigue', () => {
  const LIMIT = 24 * HOUR;

  it('builds up fatigue with the time spent awake', () => {
    expect(playerOf(accept(step(game, { type: 'scan' }))).fatigue).toBe(HOUR);
    expect(playerOf(accept(step(patch({ health: 10 }), { type: 'scan' }))).fatigue).toBe(2 * HOUR);
  });

  it('makes up for 16 hours awake with 8 hours of sleep', () => {
    const slept = accept(step(patch({ fatigue: 16 * HOUR }), { type: 'sleep', hours: 8 }));
    expect(playerOf(slept).fatigue).toBe(0);
    const partly = accept(step(patch({ fatigue: 16 * HOUR }), { type: 'sleep', hours: 3 }));
    expect(playerOf(partly).fatigue).toBe(10 * HOUR);
    const over = accept(step(patch({ fatigue: HOUR }), { type: 'sleep', hours: 8 }));
    expect(playerOf(over).fatigue).toBe(0);
  });

  it('allows only sleep from the exhaustion limit on', () => {
    const tired = patch({ fatigue: LIMIT - 1 });
    expect(isExhausted(playerOf(tired))).toBe(false);
    expect(step(tired, { type: 'rest' }).ok).toBe(true);

    const spent = patch({ fatigue: LIMIT });
    expect(isExhausted(playerOf(spent))).toBe(true);
    for (const action of [
      ...DIRECTIONS.map((direction): Action => ({ type: 'move', direction })),
      { type: 'search' },
      { type: 'scan' },
      { type: 'rest' },
    ] satisfies Action[]) {
      const result = step(spent, action);
      expect(result).toMatchObject({ ok: false, reason: 'exhausted' });
      expect(result.state).toBe(spent);
    }
    expect(step(spent, { type: 'sleep', hours: 1 }).ok).toBe(true);
  });
});

describe('a longer run', () => {
  it('rolls over days on the shared clock', () => {
    let state = patch({ collar: 'disarmed' });
    for (let day = 1; day <= 7; day++) {
      expect(clockAt(state.time)).toMatchObject({ day, hour: 6, minute: 0, second: 0 });
      for (let hour = 0; hour < 16; hour++) state = accept(step(state, { type: 'scan' }));
      expect(clockAt(state.time)).toMatchObject({ day, hour: 22, isNight: true });
      state = accept(step(state, { type: 'sleep', hours: 8 }));
    }
    expect(clockAt(state.time).day).toBe(8);
  });
});
