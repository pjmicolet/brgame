import { CONFIG } from './config.ts';
import { generateIsland } from './island.ts';
import { createRng, RNG_STREAM } from './rng.ts';
import type { Contestant, ContestantId, GameState, Position } from './types.ts';

const PLAYER_ID: ContestantId = 0;

export function createContestant(id: ContestantId, position: Position): Contestant {
  const { maxHealth, stat } = CONFIG.contestant;
  return {
    id,
    position,
    health: maxHealth,
    maxHealth,
    stats: { conversation: stat, fighting: stat, survival: stat },
    items: [],
    fatigue: 0,
    activity: null,
  };
}

/** Start a run. `seed` is a 32-bit unsigned integer. */
export function createGame(seed: number): GameState {
  const { map, sites, start } = generateIsland(seed);
  return {
    seed,
    rng: createRng(seed, RNG_STREAM.play),
    time: 0,
    playerId: PLAYER_ID,
    map,
    sites,
    contestants: [createContestant(PLAYER_ID, start)],
  };
}
