import type { GameState, IslandMap, LootState, Position, Site } from '../../src/sim/index.ts';
import { setUpGame } from '../../src/sim/game.ts';
import { stockLargePlace } from '../../src/sim/large-loot.ts';
import { deepFreeze, patchContestant, playerOf } from './helpers.ts';

/** The starts of games with many seeds, for checks that only read them. */

export type Seeds = readonly number[];
export const seedsBelow = (count: number): Seeds => Array.from({ length: count }, (_, seed) => seed);

const games = new Map<number, GameState>();

/** Nobody has left the base yet. Built once in each test file, as making an island is what takes long. */
export function gameOf(seed: number): GameState {
  const game = games.get(seed) ?? deepFreeze(setUpGame(seed));
  games.set(seed, game);
  return game;
}

export function islandOf(seed: number): { map: IslandMap; sites: readonly Site[]; start: Position } {
  const game = gameOf(seed);
  return { map: game.map, sites: game.sites, start: playerOf(game).position };
}

/** The player with the island to themselves, who can act from the start. */
export function aloneOn(seed: number): GameState {
  const game = gameOf(seed);
  return patchContestant({ ...game, contestants: [playerOf(game)] }, 0, { departsAt: 0 });
}

/** The first seed with the hospital in this state. */
export const seedWithHospital = (loot: LootState): number =>
  seedsBelow(50).find((seed) => stockLargePlace(seed, 'hospital').loot === loot) as number;
