import { describe, expect, it } from 'vitest';
import {
  CONFIG,
  createGame,
  encounterChoices,
  encounterView,
  parseReplay,
  playReplay,
  recordAction,
  startReplay,
  step,
  type Contestant,
  type ContestantId,
  type DraftState,
  type GameEvent,
  type GameState,
} from '../../src/sim/index.ts';
import { memoriesOf as memoriesIn } from '../../src/sim/memories.ts';
import { strike } from '../../src/sim/blows.ts';
import { unite } from '../../src/sim/groups.ts';
import { asSeenBy } from '../../src/sim/gun-looks.ts';
import { createItem, type PlainItemType } from '../../src/sim/items.ts';
import { undergo } from '../../src/sim/lives.ts';
import { createRng } from '../../src/sim/rng.ts';
import { weighGivingIn } from '../../src/sim/threats.ts';
import type { MemoryKind } from '../../src/sim/types.ts';
import { advantageOver } from '../../src/sim/violence.ts';
import { accept, deepFreeze, playerOf, WELL_FED } from './helpers.ts';
import { ASLEEP, person, scene, stageOf, STILL, talking, typesOf, until, type Changes, type Npc } from './people.ts';

const range = (count: number) => Array.from({ length: count }, (_, i) => i);
const carrying = (...types: PlainItemType[]) => ({ items: types.map((type) => createItem(type)) });
const EMPTY_PISTOL = { items: [{ ...createItem('pistol'), shots: 0 }] };
const PISTOL = carrying('pistol');
const BREAD = carrying('bread', 'bread', 'bread');
/** Gives in to a gun, and never doubts it. */
const MEEK: Changes = { ...STILL, traits: { aggression: 30, determinism: 0 } };
const STUBBORN: Changes = { ...STILL, traits: { aggression: 60, determinism: 100 } };
const FOOD = { type: 'demand-food' } as const;
const WEAPON = { type: 'demand-weapon' } as const;

function facing(people: Npc[], player: Partial<Contestant> = {}, setUp: (draft: DraftState) => void = () => {}): GameState {
  const draft = scene(people, player);
  draft.encounter = { other: 1, stage: 'face-off', isWatched: false, cameToTalk: false, asked: [], fight: null };
  setUp(draft);
  return deepFreeze(draft) as GameState;
}
const withMates = (...ids: ContestantId[]) => (draft: DraftState) => unite(draft, [0, ...ids]);
const answersOf = (events: readonly GameEvent[]) => events.flatMap((event) => (event.type === 'threat-answered' ? [event.answer] : []));
const memoriesOf = (state: GameState, id: ContestantId): MemoryKind[] => memoriesIn((state.contestants[id] as Npc).mind).map(({ kind }) => kind);
const typesOn = (state: GameState, id: ContestantId) => state.contestants[id]?.items.map(({ type }) => type);
const answered = (start: GameState, demand: typeof FOOD | typeof WEAPON, how: string) =>
  until(start, demand, (_, events) => answersOf(events)[0] === how);
const doubted = (player: Partial<Contestant>, other: Changes = STUBBORN) =>
  answered(facing([person(1, { ...BREAD, ...other })], player), FOOD, 'called-bluff').state;

/** Of 200 people of every character, how many give up food. */
function yielding(player: Partial<Contestant>, mates = 0): number {
  return range(200).filter((i) => {
    const traits = { aggression: (i * 37) % 100, determinism: (i * 61) % 100 };
    const others = range(mates).map((k) => person(k + 2, STILL));
    const state = facing([person(1, { ...STILL, ...BREAD, traits }), ...others], player, withMates(...others.map(({ id }) => id)));
    const result = step({ ...state, rng: createRng(i, 0) }, FOOD);
    return result.ok && answersOf(result.events).includes('gave-food');
  }).length;
}

describe('demanding something', () => {
  it('is possible in a face-off and in a talk, for a weapon only if one can be seen', () => {
    const armed = person(1, { ...STILL, ...carrying('knife') });
    expect(encounterChoices(facing([armed]))).toEqual(expect.arrayContaining([FOOD, WEAPON]));
    expect(encounterChoices(talking([armed]))).toEqual(expect.arrayContaining([FOOD, WEAPON]));
    expect(encounterChoices(facing([person(1, STILL)]))).toContainEqual(FOOD);
    expect(step(facing([person(1, STILL)]), WEAPON).ok).toBe(false);
  });

  it('is not possible with a companion', () => {
    const state = talking([person(1, STILL)], PISTOL, (draft) => {
      unite(draft, [0, 1]);
      if (draft.encounter?.talk) draft.encounter = { ...draft.encounter, talk: { ...draft.encounter.talk, tree: 'companion' } };
    });
    expect(encounterChoices(state)).not.toContainEqual(FOOD);
    expect(encounterView(state)).not.toHaveProperty('impression');
  });

  it('ends a talk, and leaves them face to face', () => {
    const { state } = answered(talking([person(1, { ...MEEK, ...BREAD })], PISTOL), FOOD, 'gave-food');
    expect(stageOf(state)).toBe('face-off');
    expect(state.encounter).not.toHaveProperty('talk');
  });

  it('plays back from a saved replay', () => {
    const options = { contestants: 12, scenario: 'threat-empty-gun' } as const;
    let state = createGame(3, options);
    let replay = startReplay({ commit: 'abc1234', isDirty: false }, 3, options, state);
    for (const action of [FOOD, { type: 'fire-round' }] as const) {
      state = accept(step(state, action));
      replay = recordAction(replay, action, state);
    }
    const parsed = parseReplay(JSON.stringify(replay));
    if (!parsed.ok) throw new Error(parsed.error);
    expect(playReplay(parsed.replay)).toMatchObject({ state });
  });
});

describe('giving in', () => {
  it('happens for a gun and not for a pot lid', () => {
    const givesTo = (type: PlainItemType) => {
      const state = facing([person(1, { ...STILL, ...BREAD })], carrying(type));
      return weighGivingIn(state, state.contestants[1] as Npc, playerOf(state), 'food', false).isYes;
    };
    expect(givesTo('pistol')).toBe(true);
    expect(givesTo('pot-lid')).toBe(false);
  });

  it('happens more often to three people than to one', () => {
    expect(yielding(carrying('knife'), 2)).toBeGreaterThan(yielding(carrying('knife')) + 20);
  });

  it('does not count companions who are asleep', () => {
    const awake = facing([person(1, STILL), person(2, STILL), person(3, STILL)], {}, withMates(2, 3));
    const asleep = facing([person(1, STILL), person(2, ASLEEP), person(3, ASLEEP)], {}, withMates(2, 3));
    expect(encounterView(awake)?.impression).toBe('frightened');
    expect(encounterView(asleep)?.impression).toBe('unimpressed');
  });

  it('is less likely for the starving, for food only', () => {
    const score = (nourishedUntil: number, demand: 'food' | 'weapon') => {
      const state = facing([person(1, { ...STILL, nourishedUntil })], PISTOL);
      return weighGivingIn(state, state.contestants[1] as Npc, playerOf(state), demand, false).score;
    };
    expect(score(0, 'food')).toBeLessThan(score(WELL_FED.nourishedUntil, 'food'));
    expect(score(0, 'weapon')).toBe(score(WELL_FED.nourishedUntil, 'weapon'));
  });

  it('costs half of their food, rounded up', () => {
    const { state, events } = answered(facing([person(1, { ...MEEK, ...BREAD })], PISTOL), FOOD, 'gave-food');
    expect(events.find(({ type }) => type === 'threat-answered')).toMatchObject({ items: [{ type: 'bread' }, { type: 'bread' }] });
    expect(typesOn(state, 0)).toEqual(['pistol', 'bread', 'bread']);
    expect(typesOn(state, 1)).toEqual(['bread']);
  });

  it('costs the weapon in their hand, and nothing else', () => {
    const { state } = answered(facing([person(1, { ...MEEK, ...carrying('pot-lid', 'knife', 'bread') })], PISTOL), WEAPON, 'gave-weapon');
    expect(typesOn(state, 0)).toEqual(['pistol', 'knife']);
    expect(typesOn(state, 1)).toEqual(['pot-lid', 'bread']);
  });

  it('gets nothing from someone without food, who says so', () => {
    const { state } = answered(facing([person(1, MEEK)], PISTOL), FOOD, 'has-none');
    expect(typesOn(state, 0)).toEqual(['pistol']);
  });
});

describe('the impression beforehand', () => {
  const impression = (player: Partial<Contestant>, other: Changes = STILL) => encounterView(facing([person(1, other)], player))?.impression;

  it('goes by weapons and wounds', () => {
    expect(impression(PISTOL)).toBe('frightened');
    expect(impression(carrying('knife'))).toBe('uneasy');
    expect(impression(carrying('pot-lid'))).toBe('unimpressed');
    expect(impression({ ...carrying('knife'), health: 5 })).toBe('unimpressed');
  });

  it('does not give away that either gun is empty', () => {
    expect(impression(EMPTY_PISTOL)).toBe(impression(PISTOL));
    expect(impression(carrying('knife'), { ...STILL, ...EMPTY_PISTOL })).toBe(impression(carrying('knife'), { ...STILL, ...PISTOL }));
  });
});

describe('calling the bluff', () => {
  it('leaves three choices', () => {
    expect(encounterChoices(doubted(PISTOL))).toEqual([{ type: 'fire-round' }, { type: 'back-down' }, { type: 'attack' }]);
  });

  it('never happens without a gun, and rarely by the timid', () => {
    const calls = (player: Partial<Contestant>, other: Changes) =>
      range(200).filter((i) => {
        const result = step({ ...facing([person(1, { ...BREAD, ...other })], player), rng: createRng(i, 0) }, FOOD);
        return result.ok && stageOf(result.state) === 'bluff';
      }).length;
    expect(calls(carrying('axe'), STUBBORN)).toBe(0);
    expect(calls(PISTOL, STUBBORN)).toBeGreaterThan(60);
    expect(calls(PISTOL, MEEK)).toBe(0);
  });

  it('is answered by a round, which uses it up and convinces them', () => {
    const { state, events } = step(doubted(PISTOL), { type: 'fire-round' }) as Extract<ReturnType<typeof step>, { ok: true }>;
    expect(playerOf(state).items[0]).toMatchObject({ type: 'pistol', shots: CONFIG.fighting.shots.pistol - 1 });
    expect(typesOf(events)).toContain('fired-round');
    expect(answersOf(events)).toEqual(['gave-food']);
  });

  it('does not happen again once a round was fired', () => {
    const { state } = step(doubted(PISTOL), { type: 'fire-round' }) as Extract<ReturnType<typeof step>, { ok: true }>;
    for (const i of range(50)) {
      const again = step({ ...state, rng: createRng(i, 0) }, FOOD);
      expect(again.ok && answersOf(again.events)).not.toContain('called-bluff');
    }
  });

  it('is found to be right if the gun only clicks', () => {
    const { state, events } = step(doubted(EMPTY_PISTOL), { type: 'fire-round' }) as Extract<ReturnType<typeof step>, { ok: true }>;
    expect(typesOf(events)).toContain('gun-clicked');
    expect(['attacks-empty', 'leaves-empty']).toContain(answersOf(events)[0]);
    expect(memoriesOf(state, 1)).toContain('saw-empty');
    expect(typesOn(state, 1)).toEqual(['bread', 'bread', 'bread']);
  });

  it('makes later threats count for much less after backing down', () => {
    const before = doubted(PISTOL);
    const after = accept(step(before, { type: 'back-down' }));
    expect(stageOf(after)).toBe('face-off');
    expect(encounterView(after)?.impression).toBe('unimpressed');
  });

  it('lets the player attack', () => {
    expect(stageOf(accept(step(doubted(PISTOL), { type: 'attack' })))).toBe('fight');
  });
});

describe('what stays behind', () => {
  it('is that they remember it, and that asking again wears on them', () => {
    const start = facing([person(1, { ...MEEK, ...BREAD })], PISTOL);
    const { state } = answered(start, FOOD, 'gave-food');
    expect(memoriesOf(state, 1)).toEqual(expect.arrayContaining(['threatened', 'robbed-by']));
    const score = (one: GameState) => weighGivingIn(one, one.contestants[1] as Npc, playerOf(one), 'food', false).score;
    expect(score(state)).toBeLessThan(score(start));
  });

  it('can be revenge for food that was taken', () => {
    const vengeful: Changes = { ...STILL, ...BREAD, traits: { empathy: 0, aggression: 85, determinism: 15, temptation: 30 }, mind: { value: 'fairness' } };
    const start = facing([person(1, vengeful), person(2, STILL), person(3, STILL)], PISTOL, withMates(2, 3));
    const { state } = until(start, FOOD, ({ contestants }) => contestants[1]?.mind?.revenge != null);
    expect(state.contestants[1]?.mind?.goal?.target).toBe(0);
    expect(stageOf(state)).toBe('face-off');
  });

  it('is that companions who care about fairness mind, and others do not', () => {
    const mates = [
      person(2, { ...STILL, mind: { value: 'fairness' } }),
      person(3, { ...STILL, traits: { empathy: 15, determinism: 65, temptation: 85 }, mind: { value: 'own-life' } }),
    ];
    const { state, events } = answered(facing([person(1, { ...MEEK, ...BREAD }), ...mates], PISTOL, withMates(2, 3)), FOOD, 'gave-food');
    expect(memoriesOf(state, 2)).toContain('threatened-someone');
    expect(memoriesOf(state, 3)).not.toContain('threatened-someone');
    expect(events).toContainEqual(expect.objectContaining({ type: 'companion', what: 'argued', otherId: 2 }));
  });

  it('is nothing for a killer, who hands over nothing', () => {
    const state = facing([{ ...person(1, { ...MEEK, ...BREAD }), isKiller: true }], carrying('automatic'));
    const result = step(state, FOOD);
    expect(result.ok && typesOf(result.events)).toContain('would-not-talk');
    expect(result.ok && typesOn(result.state, 1)).toEqual(['bread', 'bread', 'bread']);
    expect(encounterView(state)?.impression).toBe('unimpressed');
  });
});

describe("someone else's empty gun", () => {
  const judge = person(1, STILL);
  const holder = person(2, EMPTY_PISTOL);

  it('is taken to be loaded', () => {
    expect(advantageOver(judge, holder)).toBe(advantageOver(judge, person(2, PISTOL)));
  });

  it('is known to its owner', () => {
    expect(advantageOver(holder, judge)).toBeLessThan(advantageOver(person(2, PISTOL), judge));
  });

  it('is known to whoever saw it click', () => {
    const draft = scene([judge, holder]);
    undergo(draft, 1, 'saw-empty', 2);
    expect(asSeenBy(draft.contestants[1] as Npc, holder)).toBe(holder);
  });

  it('is noticed by whoever it was last fired at', () => {
    const draft = scene([person(1, STILL)], { items: [{ ...createItem('pistol'), shots: 1 }] });
    strike(draft, 0, 1, 'pistol', null);
    expect(memoriesOf(draft, 1)).toContain('saw-empty');
  });
});
