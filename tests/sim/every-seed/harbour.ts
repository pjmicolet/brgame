import { expect, it } from 'vitest';
import { gameOf, type Seeds } from '../games.ts';
import { clearMinute } from '../lone-way.ts';

export function checkHarbour(seeds: Seeds): void {
  it('the soldiers of the harbour leave someone alone a way from the dunes to the quay each night', () => {
    expect(seeds.filter((seed) => clearMinute(gameOf(seed)) === undefined)).toEqual([]);
  });
}
