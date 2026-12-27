import { CONFIG } from './config.ts';
import { createRng, RNG_STREAM } from './rng.ts';
import type { Contestant, ContestantId, GameState } from './types.ts';

const PLAYER_ID: ContestantId = 0;

export function createContestant(id: ContestantId): Contestant {
  const { maxHealth, stat } = CONFIG.contestant;
  return {
    id,
    health: maxHealth,
    maxHealth,
    stats: { conversation: stat, fighting: stat, survival: stat },
    activity: null,
  };
}

/** Start a run. `seed` is a 32-bit unsigned integer. */
export function createGame(seed: number): GameState {
  return {
    seed,
    rng: createRng(seed, RNG_STREAM.play),
    time: 0,
    playerId: PLAYER_ID,
    contestants: [createContestant(PLAYER_ID)],
  };
}
