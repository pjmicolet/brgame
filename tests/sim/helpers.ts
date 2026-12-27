import {
  createGame,
  type Contestant,
  type GameState,
  type Item,
  type Past,
  type StepResult,
} from '../../src/sim/index.ts';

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

/** A game with nobody but the player, who can act from the start. */
export const soloGame = (seed: number): GameState => createGame(seed, { contestants: 1 });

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

/** Food for longer than a run lasts, for tests where hunger is beside the point. */
export const WELL_FED = { nourishedUntil: 8 * 24 * 3600 } as const;

export const FOOD: Item = { kind: 'food', type: 'bread', owner: null };
export const WEAPON: Item = { kind: 'weapon', type: 'bat', owner: null };

/** The state after a step that is expected to succeed. */
export function accept(result: StepResult): GameState {
  if (!result.ok) throw new Error(`Rejected: ${result.reason}`);
  return result.state;
}

export function playerOf(state: GameState): Contestant {
  const player = state.contestants[state.playerId];
  if (!player) throw new Error('No player');
  return player;
}

/** For minds in tests where it makes no difference. */
export const NO_PAST: Past = { job: 'baker', home: 'lives here', reason: 'wants to', belief: 'does' };
