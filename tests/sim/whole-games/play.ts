import type { GameEvent, GameState } from '../../../src/sim/index.ts';
import { setUpSimulation } from '../../../src/sim/game.ts';
import { playNpcs } from '../../../src/sim/step.ts';
import type { Seeds } from '../games.ts';
import { deepFreeze } from '../helpers.ts';

export interface WholeGame {
  readonly state: GameState;
  readonly events: readonly GameEvent[];
}

/** NPCs alone, from the start to the end. Takes seconds for each game. */
export const playWholeGames = (seeds: Seeds): WholeGame[] => seeds.map((seed) => deepFreeze(playNpcs(setUpSimulation(seed))));
