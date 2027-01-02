import { describe, expect, it } from 'vitest';
import { CONFIG, createGame, encounterView, step, type Contestant, type DraftState, type Encounter, type EncounterAction, type Fight, type GameState } from '../../src/sim/index.ts';
import { newTalk } from '../../src/sim/conversation.ts';
import { startFight } from '../../src/sim/fight.ts';
import { unite } from '../../src/sim/groups.ts';
import { createItem } from '../../src/sim/items.ts';
import { undergo } from '../../src/sim/lives.ts';
import { goalOf } from '../../src/sim/staging/basics.ts';
import { weighAttacking } from '../../src/sim/violence.ts';
import { deepFreeze, playerOf } from './helpers.ts';
import { person, scene, type Changes, type Npc } from './people.ts';

const RULES = CONFIG.encounters.mood;
const ARMED = { items: [createItem('automatic')] };

/** Someone who refuses to kill and has no feelings about the player, unless `me` says otherwise. */
function facing(me: Changes = {}, encounter: Partial<Encounter> = {}, player: Partial<Contestant> = {}): GameState {
  const draft = scene([person(1, me), person(2)], player);
  draft.encounter = { other: 1, stage: 'face-off', isWatched: false, cameToTalk: false, asked: [], fight: null, ...encounter };
  return deepFreeze(draft);
}
const moodIn = (state: GameState) => encounterView(state)?.mood;
const feeling = (feelings: { trust?: number; fear?: number }): Changes => ({
  mind: { feelings: [{ toward: 0, affection: 0, trust: 0, fear: 0, ...feelings }] },
});
const TALKING = { stage: 'talk', talk: newTalk('stranger') } as const;
const AFRAID = feeling({ fear: 100 });
const ruthless = (empathy: number): Changes => ({
  ...AFRAID,
  traits: { empathy },
  mind: { ...AFRAID.mind, value: 'own-life', goal: goalOf('survive', null, 'home') },
});

describe('nobody with a mood', () => {
  it.each(['spotted', 'face-off', 'fight', 'chase'] as const)('is a killer, in %s', (stage) => {
    expect(moodIn(facing({ isKiller: true }, { stage }))).toBeNull();
  });

  it('is the player, whom the screen looks at like anyone else', () => {
    expect(moodIn(facing({}, { other: 0 }))).toBeNull();
  });

  it('is someone dead', () => {
    expect(moodIn(facing({ health: 0 }, { stage: 'spoils' }))).toBeNull();
  });
});

describe('what they do counts before what they feel', () => {
  it('is normal before they notice the player', () => {
    expect(moodIn(facing(AFRAID, { stage: 'spotted' }))).toBe('normal');
  });

  it('is scared on the run', () => {
    expect(moodIn(facing({}, { stage: 'chase' }))).toBe('scared');
  });

  it.each([['backs-off', 'scared'], ['raises-weapon', 'aggressive']] as const)('follows how they were startled: %s', (startled, mood) => {
    expect(moodIn(facing({}, { startled }))).toBe(mood);
  });

  it.each(['backs-off', 'raises-weapon'] as const)('follows their feelings once they talk, after they were startled: %s', (startled) => {
    const moodOf = (me: Changes) => moodIn(facing(me, { ...TALKING, startled }));
    expect(moodOf(feeling({ trust: 100 }))).toBe('normal');
    expect(moodOf(feeling({ trust: RULES.suspiciousUpTo }))).toBe('suspicious');
    expect(moodOf(AFRAID)).toBe('scared');
  });

  it('is aggressive when they threaten the player, however afraid', () => {
    const threat = { demand: 'food', text: '', looks: 0, hasProved: false } as const;
    expect(moodIn(facing(AFRAID, { stage: 'threatened', threat }))).toBe('aggressive');
  });

  it('is aggressive when they call a bluff', () => {
    expect(moodIn(facing(AFRAID, { stage: 'bluff', demand: 'food' }))).toBe('aggressive');
  });
});

describe('in a fight', () => {
  const duel: Fight = { between: [0, 1], isSurprise: false, turns: 2, inHand: [null, null], hasPleaded: [false, false], offer: null };
  const fighting = (changes: Partial<Fight>) => moodIn(facing(AFRAID, { stage: 'fight', fight: { ...duel, ...changes } }));

  it('is aggressive, however afraid they are', () => {
    expect(fighting({})).toBe('aggressive');
  });

  it('is scared while they offer to stop, and no longer once they fight on', () => {
    expect(fighting({ hasPleaded: [false, true], offer: 'words' })).toBe('scared');
    expect(fighting({ hasPleaded: [false, true] })).toBe('aggressive');
  });

  it('is scared once they have tried to run, but not if the player has', () => {
    expect(fighting({ failedRuns: [1] })).toBe('scared');
    expect(fighting({ failedRuns: [0] })).toBe('aggressive');
  });

  it.each([
    ['strikes', 'aggressive'], ['protects', 'aggressive'], ['pleads', 'scared'], ['runs', 'scared'],
  ] as const)('of several goes by what this person does: %s', (stance, mood) => {
    const melee = meleeWith((one) => (one.id === 1 ? { ...one, stance } : one));
    expect(moodIn(melee)).toBe(mood);
  });

  it('of several goes by who made the offer', () => {
    expect(moodIn(meleeWith((one) => one, 1))).toBe('scared');
    expect(moodIn(meleeWith((one) => one, 2))).toBe('aggressive');
  });

  describe.each(['stopped', 'holds-back'] as const)('of several, for someone out of it: %s', (stance) => {
    const moodOf = (me: Changes) => {
      const draft = structuredClone(createGame(1, { scenario: 'fight-two-each' })) as DraftState;
      const encounter = draft.encounter as NonNullable<DraftState['encounter']>;
      const fight = encounter.fight as NonNullable<typeof encounter.fight>;
      const melee = fight.melee as NonNullable<typeof fight.melee>;
      const id = encounter.other;
      melee.people = melee.people.map((one) => (one.id === id ? { ...one, stance } : one));
      draft.contestants[id] = { ...person(id, me), position: playerOf(draft).position };
      return { mood: moodIn(draft), draft, id };
    };

    it('goes by their feelings', () => {
      expect(moodOf(AFRAID).mood).toBe('scared');
      expect(moodOf(feeling({ trust: RULES.suspiciousUpTo })).mood).toBe('suspicious');
      expect(moodOf({}).mood).toBe('normal');
    });

    it('is never aggressive, even for someone who would attack', () => {
      const { mood, draft, id } = moodOf(ruthless(0));
      expect(weighAttacking(draft, draft.contestants[id] as Npc, playerOf(draft)).score).toBeGreaterThanOrEqual(RULES.aggressiveFrom);
      expect(mood).toBe('scared');
    });
  });

  type People = NonNullable<Fight['melee']>['people'];
  function meleeWith(change: (one: People[number]) => People[number], offeredBy?: number): GameState {
    const draft = scene([person(1), person(2)]);
    unite(draft, [1, 2]);
    const fight = startFight(draft, 0, 1, false);
    const melee = fight.melee as NonNullable<Fight['melee']>;
    const offer = offeredBy === undefined ? null : { id: offeredBy, isForAll: false };
    draft.encounter = {
      other: 1, stage: 'fight', isWatched: true, cameToTalk: false, asked: [],
      fight: { ...fight, offer: offer && 'words', melee: { ...melee, people: melee.people.map(change), offeredBy: offer } },
    };
    return draft;
  }
});

describe.each([['face to face', {}], ['in a talk', TALKING], ['in a talk with a companion', { stage: 'talk', talk: newTalk('companion') }]] as const)(
  'by feeling, %s',
  (_, encounter) => {
    const moodOf = (me: Changes, player = {}) => moodIn(facing(me, encounter, player));

    it('is normal without any reason for something else', () => {
      expect(moodOf({})).toBe('normal');
    });

    it('is scared from a certain fear on', () => {
      expect(moodOf(feeling({ fear: RULES.scaredFrom }))).toBe('scared');
      expect(moodOf(feeling({ fear: RULES.scaredFrom - 1 }))).toBe('normal');
    });

    it('is scared of a player who looks far more dangerous', () => {
      expect(moodOf({}, ARMED)).toBe('scared');
    });

    it('is suspicious up to a certain trust', () => {
      expect(moodOf(feeling({ trust: RULES.suspiciousUpTo }))).toBe('suspicious');
      expect(moodOf(feeling({ trust: RULES.suspiciousUpTo + 1 }))).toBe('normal');
    });

    it('is scared rather than suspicious', () => {
      expect(moodOf(feeling({ fear: RULES.scaredFrom, trust: -100 }))).toBe('scared');
    });
  },
);

describe('a frightened manner', () => {
  const TIMID: Changes = { traits: { aggression: 10, determinism: 30 } };

  it('is scared, face to face and in a talk', () => {
    expect(moodIn(facing(TIMID))).toBe('scared');
    expect(moodIn(createGame(1, { scenario: 'talk-frightened', contestants: 12 }))).toBe('scared');
  });

  it('counts less than distrust', () => {
    expect(moodIn(facing({ ...TIMID, ...feeling({ trust: RULES.suspiciousUpTo }) }))).toBe('suspicious');
  });

  it.each([1, 2, 3, 4, 5])('leaves the wary suspicious, seed %i', (seed) => {
    expect(moodIn(createGame(seed, { scenario: 'meet-wary', contestants: 12 }))).toBe('suspicious');
  });

  it('does not make a companion scared', () => {
    const draft = structuredClone(facing(TIMID, { stage: 'talk', talk: newTalk('companion') })) as DraftState;
    unite(draft, [0, 1]);
    expect(moodIn(draft)).toBe('normal');
  });
});

it('is not suspicious only because the player makes them uneasy', () => {
  const state = facing({}, {}, { items: [createItem('knife')] });
  expect(encounterView(state)).toMatchObject({ impression: 'uneasy', mood: 'normal' });
});

it('is suspicious of a player who may have killed a companion, however much they trust them', () => {
  const draft = structuredClone(facing(feeling({ trust: 100 }))) as DraftState;
  undergo(draft, 1, 'suspected', 0);
  expect(moodIn(draft)).toBe('suspicious');
});

describe('about to turn on the player', () => {
  it('is aggressive from a certain score on, even if afraid', () => {
    const seen = Array.from({ length: 100 }, (_, empathy) => {
      const state = facing(ruthless(empathy));
      const isNear = weighAttacking(state, state.contestants[1] as Npc, playerOf(state)).score >= RULES.aggressiveFrom;
      expect(moodIn(state)).toBe(isNear ? 'aggressive' : 'scared');
      return isNear;
    });
    expect(new Set(seen).size).toBe(2);
  });

  it('shows in a talk as well, once what was said has made it worse', () => {
    const after = (affection: number) =>
      moodIn(facing(ruthless(50), { ...TALKING, talk: { ...TALKING.talk, moved: { affection, trust: 0, fear: 0 } } }));
    expect(after(100)).toBe('scared');
    expect(after(-100)).toBe('aggressive');
  });
});

describe('during an encounter', () => {
  const act = (state: GameState, action: EncounterAction): GameState => {
    const result = step(state, action);
    if (!result.ok) throw new Error(result.reason);
    return result.state;
  };

  it('changes when the player attacks', () => {
    const before = createGame(1, { scenario: 'meet-friendly', contestants: 12 });
    expect(moodIn(before)).toBe('normal');
    const after = act(before, { type: 'attack' });
    expect(after.encounter?.stage).toBe('fight');
    expect(moodIn(after)).not.toBe('normal');
  });

});

describe('someone who accuses the player', () => {
  const accusing = (change: Partial<Npc['mind']>) => {
    const state = createGame(1, { scenario: 'hunter-talks', contestants: 12 });
    const id = state.encounter?.other;
    const contestants = state.contestants.map((one) => (one.id === id && one.mind ? { ...one, mind: { ...one.mind, ...change } } : one));
    return encounterView({ ...state, contestants });
  };

  it('is suspicious if they would not attack', () => {
    const calm = { base: 'pacifist', feelings: [{ toward: 0, affection: 100, trust: 100, fear: 0 }] } as const;
    expect(accusing(calm)).toMatchObject({ accusation: expect.any(String), mood: 'suspicious' });
  });

  it('is aggressive if they are about to', () => {
    expect(accusing({})).toMatchObject({ accusation: expect.any(String), mood: 'aggressive' });
  });
});
