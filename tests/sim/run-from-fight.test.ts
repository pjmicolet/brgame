import { describe, expect, it } from 'vitest';
import type { Contestant, ContestantId, DraftState, Fight, GameEvent } from '../../src/sim/index.ts';
import { escapeOdds } from '../../src/sim/blows.ts';
import { chooseMove, startFight, takeFightTurn } from '../../src/sim/fight.ts';
import { unite } from '../../src/sim/groups.ts';
import { createRng } from '../../src/sim/rng.ts';
import { person, scene, type Changes, type Npc } from './people.ts';

const UNHURT = person(1);
const DYING = person(1, { health: 1 });
const CHASER = person(2);
const failedBy = (...failedRuns: ContestantId[]): Fight => ({
  between: [2, 1], isSurprise: false, turns: 4, inHand: [null, null], hasPleaded: [false, false], offer: null, failedRuns,
});
const draftOf = (runner: Changes = {}, more: Npc[] = []): DraftState => {
  const draft = scene([person(1, runner), CHASER, ...more]);
  if (more.length > 0) unite(draft, [1, ...more.map(({ id }) => id)]);
  return draft;
};

/** Person 2 has attacked `runner`, who tries to run with dice that fail. */
function failToRun(draft: DraftState, runner: ContestantId): Fight {
  const fight = startFight(draft, 2, runner, false);
  for (let seed = 0; seed < 50; seed++) {
    draft.rng = createRng(seed, 0);
    const events: GameEvent[] = [];
    const turn = takeFightTurn(draft, fight, runner, { type: 'flee' }, events);
    if (draft.contestants[runner]?.activity === null) return turn.fight;
    draft.contestants[runner] = { ...(draft.contestants[runner] as Contestant), activity: null };
  }
  throw new Error('They always got away');
}

describe('the chance to get away from a fight', () => {
  it('is 30% at first for someone unhurt, and never under 10%', () => {
    expect(escapeOdds(failedBy(), UNHURT, CHASER)).toBe(30);
    expect(escapeOdds(failedBy(), DYING, CHASER)).toBe(10);
  });

  it('goes up by 15 points with each failed try, to 95% at most', () => {
    expect(escapeOdds(failedBy(1), UNHURT, CHASER)).toBe(45);
    expect(escapeOdds(failedBy(1, 1), UNHURT, CHASER)).toBe(60);
    expect(escapeOdds(failedBy(1), DYING, CHASER)).toBe(25);
    expect(escapeOdds(failedBy(1, 1, 1, 1), UNHURT, CHASER)).toBe(90);
    expect(escapeOdds(failedBy(1, 1, 1, 1, 1), UNHURT, CHASER)).toBe(95);
  });

  it('does not go up with the failed tries of others', () => {
    expect(escapeOdds(failedBy(2, 3, 2), UNHURT, CHASER)).toBe(30);
  });
});

describe('a failed try to run', () => {
  it.each([['the player', 0], ['an NPC', 1]] as const)('counts for %s', (_, runner) => {
    expect(failToRun(draftOf(), runner).failedRuns).toEqual([runner]);
  });

  it('counts among companions too', () => {
    const fight = failToRun(draftOf({}, [person(3)]), 1);
    expect(fight.melee).toBeDefined();
    expect(fight.failedRuns).toEqual([1]);
  });

  it('is forgotten in the next fight', () => {
    const draft = draftOf();
    failToRun(draft, 1);
    expect(startFight(draft, 2, 1, false).failedRuns).toBeUndefined();
  });

  it('makes NPCs prefer running to asking for peace', () => {
    const draft = draftOf({ health: 40, items: [], traits: { aggression: 10, determinism: 30 } });
    const choose = (fight: Fight) => chooseMove(draft, fight, 1).move.type;
    expect(choose(failedBy())).toBe('talk');
    expect(choose(failedBy(1, 1, 1))).toBe('flee');
  });
});
