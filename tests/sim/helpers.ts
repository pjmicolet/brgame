import type { Contestant, GameState } from '../../src/sim/index.ts';

/** Freeze a state all the way down, so any attempt to mutate it throws. */
export function deepFreeze<T>(value: T): T {
  if (typeof value === 'object' && value !== null && !Object.isFrozen(value)) {
    Object.freeze(value);
    Object.values(value).forEach(deepFreeze);
  }
  return value;
}

export function roundTrip<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

/** Copy a state with one contestant changed. */
export function patchContestant(
  state: GameState,
  id: number,
  patch: Partial<Contestant>,
): GameState {
  return {
    ...state,
    contestants: state.contestants.map((c) => (c.id === id ? { ...c, ...patch } : c)),
  };
}
