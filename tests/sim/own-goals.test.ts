import { describe, expect, it } from 'vitest';
import { CONFIG, type ContestantId, type Goal, type GoalKind } from '../../src/sim/index.ts';
import { setUpGame } from '../../src/sim/game.ts';
import { fromGoal, foodWantedFor, pressurePercentOf } from '../../src/sim/own-goals.ts';
import { weighRevenge } from '../../src/sim/revenge/taking-up.ts';
import { witnessKilling } from '../../src/sim/revenge/witnessing.ts';
import { goalOf } from '../../src/sim/staging/basics.ts';
import { weighAttacking } from '../../src/sim/violence.ts';
import { HERE, HOUR, person, scene, type Changes, type Npc } from './people.ts';

const npcs = Array.from({ length: 10 }, (_, seed) => setUpGame(seed)).flatMap(({ contestants }) => contestants.filter((one): one is Npc => one.mind !== null));

describe('the goal someone starts with', () => {
  it('follows from their base, unless it is about someone', () => {
    for (const { mind: { base, goal } } of npcs) {
      const { goals } = CONFIG.bases[base];
      if (!goal || goal.target !== null) continue;
      expect(goals?.kinds[goal.kind]?.[goal.why], `${base}: ${goal.kind} for ${goal.why}`).toBeGreaterThan(0);
    }
  });

  it('is as strong as their base has it', () => {
    for (const { mind: { base, goal } } of npcs) {
      if (!goal) continue;
      const { min, max } = CONFIG.bases[base].goals!.strength;
      expect(goal.strength).toBeGreaterThanOrEqual(min);
      expect(goal.strength).toBeLessThanOrEqual(max);
    }
  });

  it('is there for everyone but the killers and the joker', () => {
    for (const { mind: { base, goal } } of npcs) expect(goal === null, base).toBe(base === 'killer' || base === 'joker');
    expect(npcs.some(({ isKiller }) => isKiller)).toBe(true);
  });

  it('is never to recover yet', () => {
    expect(npcs.map(({ mind }) => mind.goal?.kind)).not.toContain('recover' satisfies GoalKind);
  });
});

describe('the strength of a goal', () => {
  const withStrength = (goal: Goal, strength: number) => ({ goal: { ...goal, strength } });

  it('is in proportion to what the goal adds', () => {
    const points = (strength: number) => fromGoal(withStrength(goalOf('company'), strength), 'join')[0]?.points;
    expect([25, 50, 100].map(points)).toEqual([11, 22, 44]);
    expect(points(0)).toBeCloseTo(0);
  });

  it('makes someone readier to attack whom they are after', () => {
    const score = (strength: number) => {
      const draft = scene([person(1, { mind: { value: 'family', ...withStrength(goalOf('kill', 2), strength) } }), person(2)]);
      return weighAttacking(draft, draft.contestants[1] as Npc, draft.contestants[2] as Npc).score;
    };
    expect(score(90)).toBeGreaterThan(score(50));
    expect(score(50)).toBeGreaterThan(score(10));
  });

  it('counts for the pressure of time and the food they want', () => {
    const of = (strength: number) => withStrength(goalOf('survive'), strength);
    expect([0, 50, 100].map((strength) => pressurePercentOf(of(strength)))).toEqual([100, 130, 160]);
    expect([0, 50, 100].map((strength) => foodWantedFor(of(strength)))).toEqual([0, 2, 4]);
  });

  it('is nothing without a goal', () => {
    expect(fromGoal({ goal: null }, 'attack', [1])).toEqual([]);
    expect([pressurePercentOf({ goal: null }), foodWantedFor({ goal: null })]).toEqual([100, 0]);
  });
});

describe('someone whose sister is murdered', () => {
  const SISTER: ContestantId = 3;
  const seeker = (changes: Changes = {}): Npc =>
    person(1, {
      traits: { aggression: 85, determinism: 65 }, position: { x: HERE.x + 2, y: HERE.y }, ties: [{ kind: 'family', with: SISTER }], ...changes,
      mind: { value: 'family', goal: { ...goalOf('find', SISTER), strength: 80 }, ...changes.mind },
    });
  /** 2 kills the sister. */
  function murder(hasSeenIt: boolean) {
    const draft = scene([seeker(), person(2), person(SISTER)]);
    if (hasSeenIt) draft.meetings = [{ between: [1, SISTER], aware: [1], hasLooked: true }];
    witnessKilling(draft, SISTER, 2, []);
    return draft;
  }

  it('goes after the murderer as strongly, with the murder as the cause in their history', () => {
    const draft = murder(true);
    expect(draft.contestants[1]?.mind?.goal).toEqual({ ...goalOf('kill', 2), strength: 80 });
    const changed = draft.history.find(({ who, type }) => who === 1 && type === 'changed-goal');
    expect(changed?.reasons[0]).toEqual({ type: 'situation', situation: 'lost-kin', about: SISTER });
  });

  it('goes on looking while they do not know', () => {
    expect(murder(false).contestants[1]?.mind?.goal).toMatchObject({ kind: 'find', target: SISTER });
  });

  it('is readier to avenge whom they were looking for', () => {
    const wrong = { kind: 'killed-kin', victim: SISTER, harm: 0, wasAttacked: false, time: 0, position: HERE, toldBy: null } as const;
    const score = (goal: Goal) => weighRevenge(seeker({ mind: { goal } }), 2, wrong, HOUR).score;
    expect(score(goalOf('find', SISTER))).toBeGreaterThan(score(goalOf('find', 4)));
  });
});
