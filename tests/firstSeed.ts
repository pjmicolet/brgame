import { createGame, type GameState, type ScenarioId } from '../src/sim/index.ts';

/** Few people, so that starting many games stays fast. */
export const startWithFew = (scenario: ScenarioId, seed: number): GameState => createGame(seed, { contestants: 12, scenario });

/** What `find` gives for the first seed, from 1, where the situation comes up, as who meets whom changes with the rules. */
export function firstSeed<Found>(situation: string, find: (seed: number) => Found | null, limit = 100): Found {
  for (let seed = 1; seed <= limit; seed++) {
    const found = find(seed);
    if (found !== null) return found;
  }
  throw new Error(`None of the first ${limit} seeds gives: ${situation}`);
}
