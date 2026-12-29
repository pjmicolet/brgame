import { expect } from 'vitest';
import { isAlive, isWalkable, simulateGame, terrainAt } from '../../src/sim/index.ts';

/** Whole runs of NPCs alone. The seeds are spread over several test files, so that they run at the same time. */
export function checkWholeRuns(from: number, to: number): void {
  // An illegal choice throws.
  for (let seed = from; seed < to; seed++) {
    const end = simulateGame(seed);
    expect(end.outcome).not.toBeNull();
    expect(end.contestants.every((c) => isAlive(c) === (c.death === null))).toBe(true);
    expect(end.contestants.every((c) => isWalkable(terrainAt(end.map, c.position)))).toBe(true);
  }
}
