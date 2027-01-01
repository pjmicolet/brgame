import { describe, expect, it } from 'vitest';
import { createGame, isScenario, SCENARIOS, visibleScene, type ScenarioId } from '../../src/sim/index.ts';
import { walkFor } from '../../src/sim/ways.ts';
import { playerOf } from './helpers.ts';
import { checks } from './scenario-checks.ts';

const range = (count: number) => Array.from({ length: count }, (_, i) => i);

describe('scenarios', () => {
  it('are all listed once and all checked here', () => {
    const ids = SCENARIOS.map(({ id }) => id);
    expect(new Set(ids)).toEqual(new Set(Object.keys(checks)));
    expect(new Set(SCENARIOS.map(({ label }) => label)).size).toBe(ids.length);
    expect(ids.every(isScenario)).toBe(true);
    for (const value of ['nowhere', 'toString', '', null, 1]) expect(isScenario(value)).toBe(false);
  });

  it('need someone else, if they are about someone', () => {
    expect(() => createGame(1, { contestants: 1, scenario: 'meet-wary' })).toThrow(RangeError);
    expect(() => createGame(1, { contestants: 2, scenario: 'talk-grieving' })).toThrow('at least 3');
    expect(() => createGame(1, { scenario: 'nowhere' as ScenarioId })).toThrow('Unknown scenario: "nowhere"');
    expect(playerOf(createGame(1, { contestants: 1, scenario: 'night' })).location).toBeNull();
  });

  it('find every room, even on islands that were made without it', { timeout: 60_000 }, () => {
    const added = range(40).map((seed) => {
      const state = createGame(seed, { contestants: 1, scenario: 'room-ward' });
      expect(visibleScene(state, 0)?.roomKind).toBe('ward');
      return state.sites.length - createGame(seed, { contestants: 1 }).sites.length;
    });
    expect(added.some((count) => count > 0)).toBe(true);
    expect(added.filter((count) => count === 0).length).toBeGreaterThan(20);
  });

  it.each(['code-hospital', 'code-mine', 'code-power-station', 'code-lighthouse'] as const)('%s starts where the player can walk out', (scenario) => {
    // On seed 5, the first free tile at the part in the power station is shut in by furniture.
    for (const seed of range(8)) {
      const state = createGame(seed, { contestants: 1, scenario });
      expect(() => walkFor(state, { type: 'leave' }), `seed ${seed}`).not.toThrow();
    }
  });
});
