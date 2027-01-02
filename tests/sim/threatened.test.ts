import { describe, expect, it } from 'vitest';
import {
  CONFIG, encounterChoices, encounterView, parseReplay, playReplay, recordAction, startReplay, createGame, step,
  type Contestant, type ContestantId, type DraftState, type EncounterAction, type GameEvent, type GameState,
} from '../../src/sim/index.ts';
import { memoriesOf } from '../../src/sim/memories.ts';
import { planThreat } from '../../src/sim/demanding.ts';
import { readingOf, weighHurting } from '../../src/sim/demeanour.ts';
import { openThreat } from '../../src/sim/encounters/threat-opening.ts';
import { unite } from '../../src/sim/groups.ts';
import { createItem, type PlainItemType } from '../../src/sim/items.ts';
import { accept, deepFreeze, playerOf } from './helpers.ts';
import { arrive, HOUR, person, scene, stageOf, STILL, typesOf, until, type Changes, type Npc } from './people.ts';
import { goalOf } from '../../src/sim/staging/basics.ts';

const DAY = 24 * HOUR;
const range = (count: number) => Array.from({ length: count }, (_, i) => i);
const carrying = (...types: PlainItemType[]) => ({ items: types.map((type) => createItem(type)) });
const gunWith = (shots: number) => ({ items: [{ ...createItem('pistol'), shots }] });
const STARVING = { nourishedUntil: 0 };
const FED_PLAYER = carrying('bread', 'bread', 'bread', 'knife');
/** Neither afraid nor willing to attack anyone. */
const STEADY: Changes = { ...STILL, ...STARVING, traits: { empathy: 40, determinism: 85, temptation: 55 }, mind: { base: 'pacifist' } };
const RECKLESS: Changes = {
  ...STILL, ...STARVING,
  traits: { empathy: 5, aggression: 80, determinism: 100, temptation: 75 },
  mind: { value: 'own-life', goal: goalOf('survive') },
};
/** Would not start a fight, but hurts whoever gives in. */
const COLD: Changes = { ...RECKLESS, mind: { value: 'family', goal: goalOf('stop-killing') } };
const FEARFUL: Changes = { ...STEADY, traits: { aggression: 30, determinism: 0 } };

const planOf = (me: Npc, player: Partial<Contestant> = FED_PLAYER, setUp: (draft: DraftState) => void = () => {}) => {
  const draft = scene([me, person(2), person(3)], player);
  setUp(draft);
  return planThreat(draft, draft.contestants[1] as Npc, playerOf(draft));
};

function threatened(me: Changes, player: Partial<Contestant> = FED_PLAYER, demand: 'food' | 'weapon' = 'food'): GameState {
  const draft = scene([person(1, me)], player);
  draft.encounter = { other: 1, stage: 'face-off', isWatched: false, cameToTalk: false, asked: [], fight: null };
  openThreat(draft, 1, { demand, reasons: [{ type: 'need', need: 'no-food' }] });
  return deepFreeze(draft) as GameState;
}
const momentsOf = (events: readonly GameEvent[]) => events.flatMap((event) => (event.type === 'threatened' ? [event.moment] : []));
const wordsOf = (events: readonly GameEvent[]) => events.flatMap((event) => (event.type === 'threatened' ? [event.text] : []));
const withDice = (state: GameState, i: number): GameState => ({ ...state, rng: { a: i, b: i * 104729, c: 9, d: 1 } });
const does = (state: GameState, type: EncounterAction['type'], dice = 1) => {
  const result = step(withDice(state, dice), { type } as EncounterAction);
  if (!result.ok) throw new Error(result.reason);
  return result;
};
const historyOf = (state: GameState, who: ContestantId) => state.history.filter((one) => one.who === who).map(({ type }) => type);

describe('who threatens someone', () => {
  it('is whoever is starving and armed, and says why', () => {
    expect(planOf(person(1, { ...STEADY, ...carrying('knife'), mind: { value: 'family' } }))).toMatchObject({
      demand: 'food',
      reasons: expect.arrayContaining([{ type: 'need', need: 'hungry' }]),
    });
  });

  it('is nobody who has food and a good weapon', () => {
    expect(planOf(person(1, { ...RECKLESS, ...carrying('axe', 'bread') }))).toBeNull();
  });

  it('is decent people only when they are desperate, which the days make them sooner', () => {
    const decent = { ...STILL, ...carrying('knife'), traits: { empathy: 80 }, mind: { value: 'family' } } as const;
    const onDay = (day: number, needs: Changes = {}) =>
      planOf(person(1, { ...decent, ...needs }), FED_PLAYER, (draft) => { draft.time = (day - 1) * DAY + 2 * HOUR; });
    const hungryOn = (day: number) => onDay(day, { nourishedUntil: (day - 1) * DAY + 3 * HOUR });
    expect(onDay(7, { nourishedUntil: 9 * DAY })).toBeNull();
    expect(hungryOn(2)).toBeNull();
    expect(hungryOn(7)).not.toBeNull();
    expect(onDay(2, STARVING)).not.toBeNull();
  });

  it('is ruthless people sooner than others', () => {
    const { traits, mind } = RECKLESS;
    const setUp = (draft: DraftState) => { draft.time = DAY; };
    const hungryAt = { nourishedUntil: DAY + HOUR, ...STILL, ...carrying('knife') };
    expect(planOf(person(1, { ...hungryAt, ...(traits && { traits }), ...(mind && { mind }) }), FED_PLAYER, setUp)).not.toBeNull();
    expect(planOf(person(1, { ...hungryAt, mind: { value: 'family' } }), FED_PLAYER, setUp)).toBeNull();
  });

  it('is never a killer, a companion or someone who has done so lately', () => {
    const me = person(1, { ...RECKLESS, ...carrying('knife') });
    expect(planOf(me)).not.toBeNull();
    expect(planOf({ ...me, isKiller: true })).toBeNull();
    expect(planOf(me, FED_PLAYER, (draft) => unite(draft, [0, 1]))).toBeNull();
    const threatenedAt = (hoursAgo: number) => (draft: DraftState) => {
      draft.time = 30 * HOUR;
      draft.history = [{ time: draft.time - hoursAgo * HOUR, at: { x: 0, y: 0 }, who: 1, type: 'threatened', with: [0], reasons: [] }];
    };
    expect(planOf(me, FED_PLAYER, threatenedAt(CONFIG.threats.demanding.againAfterHours - 1))).toBeNull();
    expect(planOf(me, FED_PLAYER, threatenedAt(CONFIG.threats.demanding.againAfterHours))).not.toBeNull();
  });

  it('is nobody who is outmatched by weapon or by numbers', () => {
    const armedWith = (type: PlainItemType) => person(1, { ...RECKLESS, ...carrying(type) });
    expect(planOf(armedWith('bat'), carrying('bread', 'pistol'))).toBeNull();
    expect(planOf(armedWith('knife'), FED_PLAYER, (draft) => unite(draft, [0, 2, 3]))).toBeNull();
    expect(planOf(person(1, RECKLESS), carrying('bread'))).toBeNull();
  });

  it('can be someone who counts on an empty gun looking loaded', () => {
    expect(planOf(person(1, { ...RECKLESS, ...gunWith(0) }))).not.toBeNull();
  });
});

describe('what they demand', () => {
  const hungry = { ...RECKLESS, ...carrying('fork') };

  it('is food that they see, or can expect of someone who is not hungry', () => {
    expect(planOf(person(1, hungry), carrying('bread'))?.demand).toBe('food');
    expect(planOf(person(1, hungry), {})?.demand).toBe('food');
    expect(planOf(person(1, hungry), STARVING)).toBeNull();
  });

  it('is a weapon only if they can see a better one than their own', () => {
    const fed = person(1, { ...RECKLESS, ...carrying('frying-pan', 'bread') });
    expect(planOf(fed, carrying('bat'))?.demand).toBe('weapon');
    expect(planOf(fed, carrying('fork'))).toBeNull();
  });
});

describe('meeting someone who threatens the player', () => {
  const me = person(1, { ...STEADY, ...carrying('knife'), mind: { value: 'family', goal: goalOf('stop-killing') } });
  const isThreat = ({ encounter }: GameState) => encounter?.stage === 'threatened';

  it('begins with their words and is recorded with a reason', () => {
    const { state, events } = arrive(scene([me], FED_PLAYER), 1, isThreat);
    expect(typesOf(events)).toEqual(expect.arrayContaining(['encounter', 'threatened']));
    expect(state.history.at(-1)).toMatchObject({ who: 1, type: 'threatened', with: [0] });
    expect(state.history.at(-1)?.reasons.length).toBeGreaterThan(0);
  });

  it('does not happen to someone who is asleep', () => {
    const sleeping = { ...FED_PLAYER, activity: { action: { type: 'sleep', hours: 8 }, startedAt: HOUR, endsAt: 9 * HOUR } } as const;
    expect(() => arrive(scene([me], sleeping), 1, isThreat)).toThrow();
  });
});

describe('walking up to someone who would threaten the player', () => {
  const COMPOSED: Changes = {
    ...STEADY, ...carrying('knife'),
    traits: { empathy: 70, aggression: 25, determinism: 100, temptation: 100 },
    mind: { value: 'family', goal: goalOf('stop-killing') },
  };
  const speakTo = (type: 'approach' | 'talk', me: Changes, player: Partial<Contestant> = FED_PLAYER) => {
    const draft = scene([person(1, me)], player);
    draft.encounter = { other: 1, stage: 'spotted', isWatched: false, cameToTalk: false, asked: [], fight: null };
    return does(deepFreeze(draft) as GameState, type);
  };
  const startledIn = (events: readonly GameEvent[]) => events.find((event) => event.type === 'startled')?.reaction;

  it('brings on the threat once they have noticed', () => {
    const { state, events } = speakTo('approach', COMPOSED);
    expect(typesOf(events)).toEqual(['encounter', 'startled', 'threatened']);
    expect(stageOf(state)).toBe('threatened');
    expect(historyOf(state, 1)).toContain('threatened');
  });

  it('goes by the same rules as any other threat', () => {
    expect(stageOf(speakTo('approach', { ...COMPOSED, ...carrying('axe', 'bread') }).state)).toBe('face-off');
    expect(stageOf(speakTo('approach', COMPOSED, carrying('bread', 'automatic')).state)).toBe('face-off');
  });

  it('brings on none from someone it startles', () => {
    const { events } = speakTo('approach', { ...COMPOSED, traits: { empathy: 20, aggression: 85, determinism: 0, temptation: 45 } });
    expect(startledIn(events)).not.toBe('calms-down');
    expect(momentsOf(events)).toEqual([]);
  });

  it('brings on none from someone it wakes up', () => {
    const asleep = { activity: { action: { type: 'sleep', hours: 8 }, startedAt: HOUR, endsAt: 9 * HOUR } } as const;
    const { events } = speakTo('approach', { ...COMPOSED, ...asleep });
    expect(startledIn(events)).toBe('calms-down');
    expect(momentsOf(events)).toEqual([]);
  });

  it('is not the same as calling out, which starts a talk that no threat interrupts', () => {
    const { state, events } = speakTo('talk', COMPOSED);
    expect(momentsOf(events)).toEqual([]);
    expect(stageOf(state)).toBe('talk');
  });
});

describe('the answers to a threat', () => {
  const typesFor = (state: GameState) => encounterChoices(state).map(({ type }) => type);

  it('are to hand it over only for those who have it, and to say so for the others', () => {
    expect(typesFor(threatened({ ...STEADY, ...carrying('knife') }))).toEqual(['hand-over', 'refuse', 'analyse', 'attack', 'flee']);
    const poor = threatened({ ...STEADY, ...carrying('knife') }, {});
    expect(typesFor(poor)).toEqual(['have-nothing', 'refuse', 'analyse', 'attack', 'flee']);
    expect(step(poor, { type: 'hand-over' })).toMatchObject({ ok: false, reason: 'not-a-choice' });
  });

  it('include calling the bluff for any gun, loaded or not', () => {
    for (const shots of [0, 6]) expect(typesFor(threatened({ ...STEADY, ...gunWith(shots) }))).toContain('call-bluff');
  });

  it('show the gun they threaten with, even if a knife would do them more good', () => {
    const items = [...gunWith(0).items, ...carrying('knife').items];
    expect(encounterView(threatened({ ...STEADY, items }))?.weapon).toBe('pistol');
  });
});

describe('defying them', () => {
  it('can get the player struck before they can do anything', () => {
    for (const type of ['refuse', 'call-bluff'] as const) {
      const { state, events } = does(threatened({ ...RECKLESS, ...gunWith(6) }), type);
      expect(momentsOf(events)).toEqual(['attacks']);
      expect(events.find((event) => event.type === 'struck')).toMatchObject({ by: 'them', weapon: 'pistol' });
      expect(historyOf(state, 1)).toContain('attacked');
    }
  });

  it('can get the player shot dead', () => {
    const start = threatened({ ...RECKLESS, ...gunWith(6) }, { ...FED_PLAYER, health: 5 });
    expect(until(start, { type: 'refuse' }, ({ contestants }) => (contestants[0] as Contestant).death !== null).state.outcome).not.toBeNull();
  });

  it('makes the bold fire a round once, which uses up a shot', () => {
    const { state, events } = does(threatened({ ...STEADY, ...gunWith(6) }), 'call-bluff');
    expect(momentsOf(events)).toEqual(['proves']);
    expect(stageOf(state)).toBe('threatened');
    expect(state.contestants[1]?.items[0]?.shots).toBe(5);
    expect(momentsOf(does(state, 'call-bluff').events)).toEqual(['gives-up']);
  });

  it('makes someone with an empty gun who would not fight give up', () => {
    const { state, events } = does(threatened({ ...STEADY, ...gunWith(0) }), 'call-bluff');
    expect(momentsOf(events)).toEqual(['gives-up']);
    expect(state.encounter).toBeNull();
    expect(historyOf(state, 1)).toContain('walked-off');
  });

  it('by refusing food is remembered', () => {
    const { state } = does(threatened({ ...STEADY, ...carrying('knife') }), 'refuse');
    expect(memoriesOf((state.contestants[1] as Npc).mind)).toContainEqual(expect.objectContaining({ kind: 'refused-food', who: 0 }));
  });
});

describe('a fight that comes of a threat', () => {
  it.each([
    ['refuse', 0], ['refuse', 6], ['attack', 0], ['attack', 6],
  ] as const)('ends the threat after "%s" with %i shots in their gun, and shows the weapon they fight with', (type, shots) => {
    const items = [...gunWith(shots).items, ...carrying('knife').items];
    const { state } = until(threatened({ ...RECKLESS, items }), { type }, (after) => stageOf(after) === 'fight');
    const view = encounterView(state);
    expect(view).not.toHaveProperty('threat');
    expect(view?.weapon).toBe(shots > 0 ? 'pistol' : 'knife');
    expect(view?.fight?.people.find(({ id }) => id === 1)?.weapon).toBe(view?.weapon);
  });
});

describe('having nothing', () => {
  it('is believed by some and not by others', () => {
    expect(momentsOf(does(threatened({ ...STEADY, ...carrying('knife') }, {}), 'have-nothing').events)).toEqual(['finds-nothing']);
    expect(momentsOf(does(threatened({ ...RECKLESS, ...carrying('knife') }, {}), 'have-nothing').events)).toEqual(['attacks']);
  });
});

describe('running from a threat', () => {
  it('works unless they shoot', () => {
    expect(does(threatened({ ...RECKLESS, ...carrying('knife') }), 'flee').state.encounter).toBeNull();
    expect(momentsOf(does(threatened({ ...RECKLESS, ...gunWith(6) }), 'flee').events)).toEqual(['attacks']);
  });
});

describe('how they speak', () => {
  const ACTIONS = ['analyse', 'refuse', 'call-bluff', 'flee', 'hand-over'] as const;
  const anyone = (i: number, shots: number): Changes => ({
    ...STILL, ...STARVING, ...gunWith(shots),
    traits: { aggression: (i * 37) % 100, determinism: (i * 61) % 100, empathy: (i * 17) % 100, temptation: (i * 43) % 100 },
    mind: { value: i % 2 === 0 ? 'own-life' : 'family', goal: goalOf(i % 3 === 0 ? 'survive' : 'stop-killing') },
  });
  /** Everything said in 400 threats, with whether the gun was loaded as it was said. */
  const heard = (shots: number) =>
    range(400).flatMap((i) => {
      const start = threatened(anyone(i, shots));
      const said = [{ text: start.encounter?.threat?.text ?? '', isLoaded: shots > 0 }];
      let state = start;
      for (const k of range(4)) {
        if (state.encounter?.stage !== 'threatened') break;
        const result = does(state, ACTIONS[(i + k) % ACTIONS.length] as EncounterAction['type'], i * 7 + k);
        const hadShots = state.contestants[1]?.items.some((one) => (one.shots ?? 0) > 0) ?? false;
        const isLast = momentsOf(result.events).includes('proves') && !result.state.contestants[1]?.items.some((one) => (one.shots ?? 0) > 0);
        said.push(...wordsOf(result.events).map((text) => ({ text, isLoaded: hadShots && !isLast })));
        state = result.state;
      }
      return said;
    });

  it('always hesitates with an empty gun, so whoever says it straight has a loaded one', () => {
    for (const shots of [0, 1, 6]) {
      const straightWhileEmpty = heard(shots).filter(({ text, isLoaded }) => !isLoaded && !text.includes('...'));
      expect(straightWhileEmpty).toEqual([]);
    }
  });

  it('hesitates with a loaded gun for some, but not for all', () => {
    const texts = range(100).map((i) => threatened(anyone(i, 6)).encounter?.threat?.text ?? '');
    const hesitant = texts.filter((text) => text.includes('...')).length;
    expect(hesitant).toBeGreaterThan(10);
    expect(hesitant).toBeLessThan(90);
  });
});

describe('analysing them', () => {
  const armed = { ...STEADY, ...carrying('knife') };

  it('shows how they are, and goes on showing it', () => {
    const start = threatened({ ...FEARFUL, ...carrying('knife'), health: 60 });
    expect(encounterView(start)?.threat?.reading).toBeNull();
    const { state } = until(start, { type: 'analyse' }, (after) => after.encounter?.stage === 'threatened');
    expect(encounterView(state)?.threat?.reading).toMatchObject({ dread: 'scared', demeanour: 'desperate', condition: expect.stringMatching(/hurt/) });
  });

  it('tells nothing about a gun that their words did not', () => {
    const readings = [0, 6].map((shots) => {
      const state = threatened({ ...FEARFUL, ...gunWith(shots) });
      return readingOf(state, state.contestants[1] as Npc, playerOf(state));
    });
    expect(readings[0]).toEqual(readings[1]);
  });

  it('is mostly safe at first, and riskier each time', () => {
    const attacksAfter = (looks: number) =>
      range(300).filter((i) => {
        const start = threatened({ ...RECKLESS, ...carrying('knife') });
        const { threat } = start.encounter as NonNullable<GameState['encounter']>;
        const looked = { ...start, encounter: { ...start.encounter, threat: { ...threat, looks } } } as GameState;
        return momentsOf(does(looked, 'analyse', i).events).includes('attacks');
      }).length;
    const [first, second, third] = [0, 1, 2].map(attacksAfter) as [number, number, number];
    expect(first).toBeLessThan(45);
    expect(second).toBeGreaterThan(first + 30);
    expect(third).toBeGreaterThan(second + 30);
  });

  it('is an action of the player, who still has to answer', () => {
    const { state } = until(threatened(armed), { type: 'analyse' }, (after) => after.encounter?.stage === 'threatened');
    expect(state.encounter?.threat?.looks).toBe(1);
    expect(encounterChoices(state)).toContainEqual({ type: 'analyse' });
  });
});

describe('giving in', () => {
  it('gives them half of the food, rounded up, and they leave', () => {
    const { state, events } = does(threatened({ ...STEADY, ...carrying('knife') }), 'hand-over');
    expect(events.filter(({ type }) => type === 'gave-food')).toHaveLength(2);
    expect(momentsOf(events)).toEqual(['takes-it']);
    expect(playerOf(state).items.map(({ type }) => type)).toEqual(['bread', 'knife']);
    expect(state.encounter).toBeNull();
  });

  it('gives them the weapon they see', () => {
    const { state } = does(threatened({ ...STEADY, ...carrying('fork') }, carrying('fork', 'axe'), 'weapon'), 'hand-over');
    expect(playerOf(state).items.map(({ type }) => type)).toEqual(['fork']);
    expect(state.contestants[1]?.items.map(({ type }) => type)).toEqual(['fork', 'axe']);
  });

  it('never kills and never becomes a fight, however weak the player is', () => {
    for (const arms of [gunWith(6), carrying('axe'), carrying('automatic')]) {
      for (const health of [1, 2, 40, 100]) {
        const start = threatened({ ...COLD, ...arms }, { ...FED_PLAYER, health });
        for (const i of range(60)) {
          const { state, events } = does(start, 'hand-over', i);
          expect(playerOf(state).health).toBeGreaterThan(0);
          expect(typesOf(events)).not.toContain('fight-started');
          expect(state.encounter).toBeNull();
        }
      }
    }
  });

  it('gets the player hurt once by some of those who look cold, which uses up the shot', () => {
    const start = threatened({ ...COLD, ...gunWith(6) });
    const me = start.contestants[1] as Npc;
    expect(readingOf(start, me, playerOf(start)).demeanour).toBe('cold');
    const ends = range(100).map((i) => does(start, 'hand-over', i));
    const hurt = ends.filter(({ events }) => typesOf(events).includes('struck'));
    expect(hurt.length).toBeGreaterThan(30);
    expect(hurt.length).toBeLessThan(100);
    for (const { state, events } of hurt) {
      expect(typesOf(events).filter((type) => type === 'struck')).toHaveLength(1);
      expect(state.contestants[1]?.items.find(({ type }) => type === 'pistol')?.shots).toBe(5);
      expect(historyOf(state, 1)).toContain('hurt-anyway');
    }
  });

  it('is safe with anyone who does not look cold', () => {
    const start = threatened({ ...STEADY, ...carrying('knife') });
    expect(weighHurting(start, start.contestants[1] as Npc, playerOf(start)).isYes).toBe(false);
    for (const i of range(50)) expect(typesOf(does(start, 'hand-over', i).events)).not.toContain('struck');
  });
});

describe('a replay of a threat', () => {
  it.each(['hand-over', 'refuse', 'flee', 'attack', 'call-bluff'] as const)('plays back the same after analysing and then %s', (type) => {
    const options = { contestants: 4, scenario: 'threat-from-frightened' } as const;
    let state = createGame(3, options);
    let replay = startReplay({ commit: 'abc1234', isDirty: false }, 3, options, state);
    for (const action of [{ type: 'analyse' }, { type }] as const) {
      if (state.encounter?.stage !== 'threatened') break;
      state = accept(step(state, action));
      replay = recordAction(replay, action, state);
    }
    const parsed = parseReplay(JSON.stringify(replay));
    if (!parsed.ok) throw new Error(parsed.error);
    expect(playReplay(parsed.replay)).toMatchObject({ state });
  });
});
