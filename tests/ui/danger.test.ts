import { describe, expect, it } from 'vitest';
import {
  createGame,
  quadrantAt,
  step,
  type Action,
  type Contestant,
  type GameState,
  type Position,
} from '../../src/sim/index.ts';
import { activeQuadrants, riskOf, zoneStatus } from '../../src/ui/danger.ts';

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
    // Someone may attack the player right at the start.
    encounter: null,
    ...changes,
  };
}

const playerOf = (state: GameState) => state.contestants[state.playerId] as Contestant;
const zone = quadrantAt(EAST);
const EASTWARDS: Action = { type: 'move', direction: 'east' };
const risk = (state: GameState, action: Action = EASTWARDS) => riskOf(state, playerOf(state), action);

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

describe('warning before an action', () => {
  it('warns about a step that the sim makes fatal', () => {
    const state = game({ zones: { active: [zone], announced: [] } });
    expect(risk(state)).toBe('enters-zone');
    const result = step(state, EASTWARDS);
    expect(result.ok && result.state.outcome).toBe('died');
  });

  it('does not warn about open or merely announced areas', () => {
    expect(risk(game({}))).toBeNull();
    expect(risk(game({ zones: { active: [], announced: [zone] } }))).toBeNull();
  });

  it('warns when the area closes before the step ends', () => {
    const state = game({ time: 24 * HOUR - 60, zones: { active: [], announced: [zone] } });
    expect(risk(state)).toBe('arrives-after-dawn');
    const result = step(state, EASTWARDS);
    expect(result.ok && result.state.outcome).toBe('died');
  });

  it('does not warn with a disarmed collar or at a blocked way', () => {
    const zones = { active: [zone], announced: [] };
    expect(risk(game({ zones }, { collar: 'disarmed' }))).toBeNull();
    const state = game({ zones });
    const rows = state.map.rows.map((row) => `${row.slice(0, 16)}~${row.slice(17)}`);
    expect(risk({ ...state, map: { ...state.map, rows } })).toBeNull();
  });

  it('warns about anything that lasts past dawn in an announced area', () => {
    const zones = { active: [], announced: [quadrantAt(WEST)] };
    const state = game({ time: 22 * HOUR, zones });
    const long: Action = { type: 'sleep', hours: 4 };
    expect(risk(state, long)).toBe('stays-past-dawn');
    const result = step(state, long);
    expect(result.ok && result.state.outcome).toBe('died');

    expect(risk(state, { type: 'rest' })).toBeNull();
    expect(risk(state, { type: 'sleep', hours: 2 })).toBe('stays-past-dawn');
    const elsewhere = { active: [], announced: [zone] };
    expect(risk(game({ time: 22 * HOUR, zones: elsewhere }), long)).toBeNull();
  });
});
