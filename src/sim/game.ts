import { hoursToTicks } from './clock.ts';
import { CONFIG } from './config.ts';
import { generateIsland } from './island.ts';
import { createRng, RNG_STREAM } from './rng.ts';
import { drawZones } from './zones.ts';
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
    discovered: [],
    fatigue: 0,
    nourishedUntil: hoursToTicks(CONFIG.hunger.fullHours),
    activity: null,
    collar: 'live',
    death: null,
  };
}

/** Start a run. `seed` is a 32-bit unsigned integer. */
export function createGame(seed: number): GameState {
  const { map, sites, start } = generateIsland(seed);
  const rng = createRng(seed, RNG_STREAM.play);
  const announced = drawZones(rng, map, [], 2);
  return {
    seed,
    rng,
    time: 0,
    playerId: PLAYER_ID,
    map,
    sites,
    foraged: [],
    contestants: [createContestant(PLAYER_ID, start)],
    zones: { active: [], announced },
    outcome: null,
  };
}
