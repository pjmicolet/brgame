import { describe, expect, it } from 'vitest';
import {
  createContestant,
  createGame,
  nextActor,
  step,
  takeTurn,
  type Action,
  type GameState,
  type StepResult,
} from '../../src/sim/index.ts';
import { deepFreeze, patchContestant, roundTrip } from './helpers.ts';

const REST: Action = { type: 'rest' };
const HOUR = 3600;

function accept(result: StepResult): GameState {
  if (!result.ok) throw new Error(`Rejected: ${result.reason}`);
  return result.state;
}

function run(state: GameState, actions: Action[]): GameState {
  return actions.reduce((current, action) => accept(step(current, action)), state);
}

function withContestants(count: number): GameState {
  const game = createGame(1);
  const start = game.contestants[0]!.position;
  return {
    ...game,
    contestants: Array.from({ length: count }, (_, id) => createContestant(id, start)),
  };
}

describe('step', () => {
  it('gives identical state for the same seed and actions', () => {
    const actions = Array.from({ length: 20 }, () => REST);
    expect(run(createGame(3), actions)).toEqual(run(createGame(3), actions));
  });

  it('continues identically after a JSON round trip mid-run', () => {
    const middle = run(createGame(3), [REST, REST]);
    const restored = roundTrip(middle);
    expect(restored).toEqual(middle);
    expect(run(restored, [REST, REST])).toEqual(run(middle, [REST, REST]));
  });

  it('does not mutate the state or action it is given', () => {
    const state = deepFreeze(createGame(3));
    expect(accept(step(state, deepFreeze({ ...REST }))).time).toBe(HOUR);
    expect(state.time).toBe(0);
  });
});

describe('rejections', () => {
  it.each([null, undefined, {}, { type: 'fly' }, 'rest'])('rejects malformed action %j', (bad) => {
    const state = deepFreeze(createGame(3));
    const result = step(state, bad as unknown as Action);
    expect(result).toEqual({ ok: false, state, reason: 'invalid-action' });
    expect(result.state).toBe(state);
  });

  it('rejects the dead', () => {
    const state = patchContestant(createGame(3), 0, { health: 0 });
    expect(step(state, REST)).toMatchObject({ ok: false, reason: 'dead' });
    expect(nextActor(state)).toBeNull();
  });

  it('rejects unknown contestants', () => {
    expect(takeTurn(createGame(3), 1, REST)).toMatchObject({ reason: 'unknown-contestant' });
  });
});

describe('shared clock', () => {
  it('waits for everyone who is free now before moving on', () => {
    let state = withContestants(3);
    for (const id of [0, 1]) {
      expect(nextActor(state)).toBe(id);
      state = accept(takeTurn(state, id, REST));
      expect(state.time).toBe(0);
    }
    state = accept(takeTurn(state, 2, REST));
    expect(state.time).toBe(HOUR);
    expect(state.contestants.every((c) => c.activity === null)).toBe(true);
  });

  it('rejects anyone who is busy or not next', () => {
    const state = accept(takeTurn(withContestants(3), 0, REST));
    expect(takeTurn(state, 0, REST)).toMatchObject({ reason: 'not-your-turn' });
    expect(takeTurn(state, 2, REST)).toMatchObject({ reason: 'not-your-turn' });
  });

  it('gives the next turn to whoever is free first', () => {
    const busy = { action: REST, startedAt: 0, endsAt: 5000 };
    let state = patchContestant(withContestants(2), 0, { activity: busy });
    state = accept(takeTurn(state, 1, REST));
    expect([state.time, nextActor(state)]).toEqual([HOUR, 1]);
    state = accept(takeTurn(state, 1, REST));
    expect([state.time, nextActor(state)]).toEqual([5000, 0]);
    expect(state.contestants[1]?.activity?.endsAt).toBe(2 * HOUR);
  });

  it('skips the dead', () => {
    const state = patchContestant(withContestants(2), 0, { health: 0 });
    expect(nextActor(state)).toBe(1);
    expect(accept(takeTurn(state, 1, REST)).time).toBe(HOUR);
  });
});
