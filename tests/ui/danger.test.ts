import { describe, expect, it } from 'vitest';
import {
  createGame,
  quadrantAt,
  step,
  type Contestant,
  type GameState,
  type Position,
} from '../../src/sim/index.ts';
import { activeQuadrants, stepNeedsWarning, zoneStatus } from '../../src/ui/danger.ts';

/** An all-field island with the player just west of the boundary between two quadrants. */
const WEST: Position = { x: 15, y: 5 };
const EAST: Position = { x: 16, y: 5 };
const HOUR = 3600;

function game(changes: Partial<GameState>, player: Partial<Contestant> = {}): GameState {
  const base = createGame(1);
  const rows = base.map.rows.map((row) => ','.repeat(row.length));
  const contestant = { ...(base.contestants[base.playerId] as Contestant), position: WEST, ...player };
  return {
    ...base,
    map: { ...base.map, rows },
    contestants: base.contestants.map((c) => (c.id === base.playerId ? contestant : c)),
    zones: { active: [], announced: [] },
    ...changes,
  };
}

const playerOf = (state: GameState) => state.contestants[state.playerId] as Contestant;
const zone = quadrantAt(EAST);
const warns = (state: GameState) => stepNeedsWarning(state, playerOf(state), 'east');

describe('zone status', () => {
  it('tells active, announced, both and neither apart', () => {
    const status = (active: Position[], announced: Position[]) =>
      zoneStatus(game({ zones: { active, announced } }), EAST);
    expect(status([], [])).toBe('open');
    expect(status([zone], [])).toBe('active');
    expect(status([], [zone])).toBe('announced');
    expect(status([zone], [zone])).toBe('both');
  });

  it('lists active quadrants in reading order', () => {
    const closed = activeQuadrants(game({ zones: { active: [{ x: 2, y: 3 }], announced: [] } }));
    expect(closed.flatMap((isClosed, i) => (isClosed ? [i] : []))).toEqual([26]);
  });
});

describe('warning before a step', () => {
  it('warns about a step that the sim makes fatal', () => {
    const state = game({ zones: { active: [zone], announced: [] } });
    expect(warns(state)).toBe(true);
    const result = step(state, { type: 'move', direction: 'east' });
    expect(result.ok && result.state.outcome).toBe('died');
  });

  it('does not warn about open or merely announced areas', () => {
    expect(warns(game({}))).toBe(false);
    expect(warns(game({ zones: { active: [], announced: [zone] } }))).toBe(false);
  });

  it('warns when the area closes before the step ends', () => {
    const state = game({ time: 24 * HOUR - 60, zones: { active: [], announced: [zone] } });
    expect(warns(state)).toBe(true);
    const result = step(state, { type: 'move', direction: 'east' });
    expect(result.ok && result.state.outcome).toBe('died');
  });

  it('does not warn with a disarmed collar, inside a zone or at a blocked way', () => {
    const zones = { active: [zone], announced: [] };
    expect(warns(game({ zones }, { collar: 'disarmed' }))).toBe(false);
    expect(warns(game({ zones }, { position: { x: 17, y: 5 } }))).toBe(false);
    const state = game({ zones });
    const rows = state.map.rows.map((row) => `${row.slice(0, 16)}~${row.slice(17)}`);
    expect(warns({ ...state, map: { ...state.map, rows } })).toBe(false);
  });
});
