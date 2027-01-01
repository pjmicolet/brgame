import { describe, expect, it } from 'vitest';
import {
  createContestant,
  nextActor,
  step,
  takeTurn,
  type Action,
  type GameState,
  type Site,
} from '../../src/sim/index.ts';
import { accept, deepFreeze, patchContestant, playerOf, roundTrip, soloGame } from './helpers.ts';

const REST: Action = { type: 'rest' };
const HOUR = 3600;

/** On open ground with every cache beside the player, so that searching here draws on the RNG to find them. */
function amongCaches(): GameState {
  const game = soloGame(3);
  const house = game.sites.find(({ kind }) => kind === 'lot') as Site;
  const at = (east: number) => ({ ...house.position, x: house.position.x + east });
  const sites = game.sites.map((site) => (site.kind === 'cache' ? { ...site, position: at(2) } : site));
  return patchContestant({ ...game, sites }, 0, { position: at(1) });
}

/** Play a fixed mix of actions, skipping any that are rejected. */
function playMixed(state: GameState, count: number): GameState {
  let current = state;
  const mix: Action[] = [
    { type: 'enter' },
    { type: 'inspect', thing: 0 },
    { type: 'inspect', thing: 1 },
    { type: 'leave' },
    { type: 'scan' },
    { type: 'move', direction: 'north' },
    { type: 'move', direction: 'south' },
    { type: 'sleep', hours: 3 },
    REST,
  ];
  for (let i = 0; i < count; i++) current = step(current, mix[i % mix.length] as Action).state;
  return current;
}

function withContestants(count: number): GameState {
  const game = soloGame(1);
  const start = playerOf(game).position;
  return {
    ...game,
    contestants: Array.from({ length: count }, (_, id) => createContestant(id, start)),
  };
}

describe('step', () => {
  it('gives identical state for the same seed and actions', () => {
    const [first, last] = [playMixed(amongCaches(), 60), playMixed(amongCaches(), 60)];
    expect(first).toEqual(last);
    expect(first.rng).not.toEqual(amongCaches().rng);
  });

  it('continues identically after a JSON round trip mid-run', () => {
    // Stop before the first search, so that draws on the RNG are still to come.
    const middle = playMixed(amongCaches(), 1);
    const restored = roundTrip(middle);
    expect(restored).toStrictEqual(middle);
    const end = playMixed(middle, 60);
    expect(playMixed(restored, 60)).toStrictEqual(end);
    expect(end.rng).not.toEqual(middle.rng);
  });

  it('does not mutate the state or action it is given', () => {
    const state = deepFreeze(soloGame(3));
    expect(accept(step(state, deepFreeze({ ...REST }))).time).toBe(HOUR);
    expect(state.time).toBe(0);
  });
});

describe('rejections', () => {
  it.each([null, undefined, {}, { type: 'fly' }, 'rest'])('rejects malformed action %j', (bad) => {
    const state = deepFreeze(soloGame(3));
    const result = step(state, bad as unknown as Action);
    expect(result).toEqual({ ok: false, state, reason: 'invalid-action' });
    expect(result.state).toBe(state);
  });

  it.each<Action>([
    { type: 'move', direction: 'up' as 'north' },
    { type: 'move', direction: 'constructor' as 'north' },
    { type: 'sleep', hours: 0 },
    { type: 'sleep', hours: 1.5 },
    { type: 'sleep', hours: 11 },
    { type: 'sleep', hours: Number.NaN },
    { type: 'sleep', hours: '8' as unknown as number },
  ])('rejects bad parameters %j', (bad) => {
    const state = deepFreeze(soloGame(3));
    const result = step(state, bad);
    expect(result).toEqual({ ok: false, state, reason: 'invalid-action' });
    expect(result.state).toBe(state);
  });

  it('rejects the dead', () => {
    const state = patchContestant(soloGame(3), 0, { health: 0 });
    expect(step(state, REST)).toMatchObject({ ok: false, reason: 'dead' });
    expect(nextActor(state)).toBeNull();
  });

  it('rejects unknown contestants', () => {
    expect(takeTurn(soloGame(3), 1, REST)).toMatchObject({ reason: 'unknown-contestant' });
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
