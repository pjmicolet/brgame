import { describe, expect, it } from 'vitest';
import {
  CONFIG,
  createContestant,
  quadrantAt,
  type Contestant,
  type ContestantId,
  type DraftState,
  type GameState,
  type Mind,
  type Traits,
} from '../../src/sim/index.ts';
import { memoriesOf } from '../../src/sim/memories.ts';
import { createCharacters } from '../../src/sim/character.ts';
import { createCast } from '../../src/sim/cast.ts';
import { createItem } from '../../src/sim/items.ts';
import { undergo, reflect, rethinkGoal, weighHope } from '../../src/sim/lives.ts';
import { createMind } from '../../src/sim/npc.ts';
import { createPasts } from '../../src/sim/pasts.ts';
import { createRng } from '../../src/sim/rng.ts';
import { considerOthers } from '../../src/sim/social/considering.ts';
import { weighRobbing } from '../../src/sim/social/food.ts';
import { meet } from '../../src/sim/social/meeting.ts';
import { unite } from '../../src/sim/groups.ts';
import { qualityOf } from '../../src/sim/qualities.ts';
import { ORDINARY } from './people.ts';
import { FOOD, lived, NO_PAST, soloGame, WEAPON, WELL_FED } from './helpers.ts';
import { goalOf } from '../../src/sim/staging/basics.ts';

const HOUR = 3600;
const DAY = 24 * HOUR;

type Npc = Contestant & { mind: Mind };
type Changes = Partial<Omit<Contestant, 'mind'>> & { traits?: Partial<Traits>; mind?: Partial<Mind> };

function person(id: ContestantId, { traits, mind, ...rest }: Changes = {}): Npc {
  const character = {
    base: 'ordinary',
    traits: { ...ORDINARY, ...traits },
    modifiers: [],
    value: 'fairness',
    goal: goalOf('survive'),
    feelings: [],
  } as const;
  return {
    ...createContestant(id, { x: 40, y: 40 }),
    ...WELL_FED,
    ...rest,
    mind: { ...createMind(character, NO_PAST, 0), lingerUntil: 0, hasScattered: true, ...mind },
  };
}

const solo = soloGame(1);
/** An empty meadow. The player, 0, is far away. */
function scene(people: Npc[], time = 2 * HOUR): DraftState {
  const player = { ...createContestant(0, { x: 100, y: 100 }), ...WELL_FED };
  return {
    ...solo,
    rng: { ...solo.rng },
    time,
    map: { ...solo.map, rows: solo.map.rows.map((row) => ','.repeat(row.length)) },
    sites: [],
    zones: { active: [], announced: [] },
    contestants: [player, ...people.map((p) => ({ ...p, mind: { ...p.mind, aloneSince: time, newsDay: 1 } }))],
    contacts: [],
    fights: [],
    meetings: [],
    history: [],
    traces: {},
  };
}
const mindOf = (state: GameState, id: ContestantId) => state.contestants[id]?.mind as Mind;
const typesOf = ({ history }: GameState) => history.map(({ who, type }) => `${who} ${type}`);
const foodOf = (state: GameState, id: ContestantId) =>
  state.contestants[id]?.items.filter(({ kind }) => kind === 'food').length;
const change = (draft: DraftState, id: ContestantId, changes: Partial<Contestant>) => {
  draft.contestants[id] = { ...(draft.contestants[id] as Contestant), ...changes };
};
const asleep = { activity: { action: { type: 'sleep', hours: 8 }, startedAt: 0, endsAt: DAY } } as const;

describe('pasts', () => {
  const casts = Array.from({ length: 150 }, (_, seed) => {
    const rng = createRng(seed, 3);
    const cast = createCast(rng, CONFIG.cast.size, 0);
    const characters = createCharacters(rng, cast);
    return { cast, characters, pasts: createPasts(createRng(seed, 10), cast, characters) };
  });

  it('leave nothing unfilled, and hardly ever repeat anything', () => {
    let repeats = 0;
    for (const { cast, pasts } of casts) {
      expect(pasts.every((past) => Object.values(past).every((text) => text.length > 0 && !/[{}]/.test(text)))).toBe(true);
      expect(new Set(pasts.map(({ job }) => job)).size).toBe(cast.length);
      for (const part of ['home', 'reason', 'belief'] as const) {
        const partners = pasts.filter((_, id) => cast[id]?.ties.some((tie) => tie.kind === 'partner' && tie.with < id));
        const others = pasts.filter((past) => !partners.includes(past)).map((past) => past[part]);
        repeats += others.length - new Set(others).size;
      }
      const whole = pasts.map((past) => JSON.stringify(past));
      expect(new Set(whole).size).toBe(whole.length);
    }
    expect(repeats / casts.length).toBeLessThan(2);
  });

  it('fit their ties and age', () => {
    for (const { cast, characters, pasts } of casts) {
      cast.forEach(({ ties, age }, id) => {
        const { reason, home } = pasts[id] as (typeof pasts)[number];
        for (const { kind, with: other } of ties) {
          if (kind !== 'partner') continue;
          expect(home).toBe(pasts[other]?.home);
          expect(`${home} ${reason}`).not.toMatch(/alone(?! on a weather station)|divorce|widowed/);
          if (characters[id]?.goal?.why === 'home' && characters[other]?.goal?.why === 'home') {
            expect(reason).toBe(pasts[other]?.reason);
          }
        }
        const { goal } = characters[id] as (typeof characters)[number];
        if (goal && goal.target !== null) expect(reason).toContain(cast[goal.target]?.name.given);
        const child = /(?:daughter|son) \w+, (?:who is )?(\d+)/.exec(reason);
        if (child) expect(age - Number(child[1])).toBeGreaterThanOrEqual(CONFIG.character.home.childAgeGap);
        if (ties.some(({ kind }) => kind === 'family')) expect(reason).not.toMatch(/\b(?:mother|father|brother|sister), /);
      });
    }
  });

  it('are the same for the same seed', () => {
    const { cast, characters, pasts } = casts[5] as (typeof casts)[number];
    expect(createPasts(createRng(5, 10), cast, characters)).toEqual(pasts);
  });
});

describe('what people go through', () => {
  it('begins to starve after a while, and is saved by finding food', () => {
    const hours = CONFIG.lives.starvingAfterHours;
    const draft = scene([person(1, { nourishedUntil: 10 * HOUR })], (10 + hours) * HOUR - 1);
    reflect(draft, 1);
    expect(draft.history).toEqual([]);
    draft.time += 1;
    reflect(draft, 1);
    reflect(draft, 1);
    expect(typesOf(draft)).toEqual(['1 starving', '1 gained-modifier']);
    change(draft, 1, { items: [FOOD], mind: { ...mindOf(draft, 1), searched: { found: [FOOD], pickedClean: false } } });
    reflect(draft, 1);
    expect(typesOf(draft)).toEqual(['1 starving', '1 gained-modifier', '1 saved-by-food', '1 lost-modifier']);
    expect(mindOf(draft, 1).isStarving).toBe(false);
  });

  it('is not saved by a find that was not food, or by food that was given', () => {
    const starving = { nourishedUntil: 0, mind: { isStarving: true } };
    const armed = scene([person(1, { ...starving, items: [WEAPON], mind: { isStarving: true, searched: { found: [WEAPON], pickedClean: false } } })], DAY);
    reflect(armed, 1);
    expect(typesOf(armed)).toEqual(['1 found-weapon']);
    expect(armed.history[0]?.item).toBe(WEAPON.type);
    const fed = scene([person(1, { ...starving, items: [FOOD] })], DAY);
    reflect(fed, 1);
    expect(fed.history).toEqual([]);
    expect(mindOf(fed, 1).isStarving).toBe(false);
  });

  it('notices everything it found at once, in whatever order', () => {
    const found = [WEAPON, FOOD, createItem('radar')];
    const draft = scene([person(1, { nourishedUntil: 0, items: found, mind: { isStarving: true, searched: { found, pickedClean: false } } })], DAY);
    reflect(draft, 1);
    expect(typesOf(draft)).toEqual(['1 found-weapon', '1 saved-by-food']);
  });

  it('gets out of a closing area at the last moment, or in good time', () => {
    const area = quadrantAt({ x: 40, y: 40 });
    const { closeCallHours } = CONFIG.lives;
    for (const [left, expected] of [[closeCallHours, ['1 close-call']], [closeCallHours + 0.1, []]] as const) {
      const draft = scene([person(1)], DAY - left * HOUR);
      draft.zones = { active: [], announced: [area] };
      reflect(draft, 1);
      expect(draft.history).toEqual([]);
      change(draft, 1, { position: { x: 100, y: 100 } });
      reflect(draft, 1);
      expect(typesOf(draft)).toEqual(expected);
    }
  });

  it('feels the time alone, in a way that depends on who they are', () => {
    const wait = (traits: Partial<Traits>, hours: number) => {
      const draft = scene([person(1, { traits })]);
      draft.time += hours * HOUR;
      reflect({ ...draft }, 1);
      return draft;
    };
    const { aloneHours } = CONFIG.lives;
    expect(typesOf(wait({ empathy: 85, aggression: 40, determinism: 80 }, aloneHours))).toEqual(['1 lonely', '1 gained-modifier']);
    expect(typesOf(wait({ empathy: 0, aggression: 60, determinism: 30, temptation: 60 }, aloneHours))).toEqual(['1 at-peace']);
    expect(typesOf(wait({ empathy: 85, aggression: 40, temptation: 90 }, aloneHours - 0.1))).toEqual([]);
  });

  it('hears the names of those they knew, but not of others', () => {
    const death = { cause: 'hunger', time: 20 * HOUR } as const;
    const draft = scene([person(1, { ties: [{ kind: 'rival', with: 2 }] }), person(2, { health: 0, death }), person(3, { health: 0, death })], 20 * HOUR);
    draft.time = DAY;
    reflect(draft, 1);
    reflect(draft, 1);
    expect(draft.history).toMatchObject([{ type: 'heard-death', who: 1, with: [2] }]);
  });

  it('is changed by some of it, and the history says by what', () => {
    const draft = scene([person(1)]);
    const before = mindOf(draft, 1);
    undergo(draft, 1, 'robbed', 2);
    const after = mindOf(draft, 1);
    expect(after.traits).toEqual(before.traits);
    expect(qualityOf(after, 'empathy')).toBeLessThan(qualityOf(before, 'empathy'));
    expect(draft.history).toMatchObject([{ type: 'gained-modifier', with: [2], modifier: 'violence-given-in-to', cause: { type: 'experience', kind: 'robbed', who: 2 } }]);
  });
});

describe('hope', () => {
  const hope = (changes: Changes, now = DAY, isAlone = true) => weighHope(person(1, changes), isAlone, now).score;

  it('follows from who they are and what they remember', () => {
    expect(hope({ traits: { aggression: 35, determinism: 90 } })).toBeGreaterThan(hope({ traits: { aggression: 65, determinism: 10 } }));
    expect(hope({ mind: { experiences: [lived('starving', DAY)] } })).toBeLessThan(hope({}));
    expect(hope({ mind: { experiences: [lived('saved-by-food', DAY)] } })).toBeGreaterThan(hope({}));
    expect(hope({}, 6 * DAY)).toBeLessThan(hope({}));
    expect(hope({}, DAY, false)).toBeGreaterThan(hope({}));
    // It wears off.
    const starved = { mind: { experiences: [lived('starving', 0)] } };
    expect(hope(starved, 5 * DAY)).toBeGreaterThan(hope({}, 5 * DAY) + CONFIG.experiences.kinds.starving.hope / 2);
  });

  it('takes grief for those they cared about', () => {
    const grief = (affection: number) =>
      hope({ mind: { experiences: [lived('death', DAY, 7)], feelings: [{ toward: 7, affection, trust: 0, fear: 0 }] } });
    expect(grief(80)).toBeLessThan(grief(30));
    expect(grief(0)).toBe(hope({}));
    expect(grief(-50)).toBeGreaterThan(hope({}));
  });

  const blows = [lived('robbed', DAY), lived('starving', DAY), lived('lonely', DAY), lived('slipped-away', DAY, 9)];
  const lose = (changes: Changes) => {
    const draft = scene([person(1, { ...changes, mind: { experiences: blows, ...changes.mind } })], DAY);
    reflect(draft, 1);
    return draft;
  };

  it('once lost, turns people to different things, which can change their goal', () => {
    const cases = [
      [{ aggression: 85, determinism: 65 }, 'take-risks', 'leave'],
      [{ aggression: 30, determinism: 0 }, 'give-up', 'survive'],
      [{ empathy: 100, aggression: 40, determinism: 70, temptation: 40 }, 'seek-company', 'company'],
    ] as const;
    for (const [traits, outlook, goal] of cases) {
      const draft = lose({ traits });
      expect(draft.history[0]).toMatchObject({ type: 'lost-hope', outlook });
      expect(draft.history[0]?.reasons[0]).toMatchObject({ type: 'memory', memory: 'robbed' });
      expect(mindOf(draft, 1).outlook).toBe(outlook);
      expect(mindOf(draft, 1).goal?.kind).toBe(goal);
      if (goal !== 'survive') {
        expect(draft.history[1]).toMatchObject({ type: 'changed-goal', goal: { kind: goal }, reasons: [{ type: 'outlook', outlook }] });
      }
    }
  });

  it('comes back, and not at the first sign', () => {
    const draft = lose({ traits: { aggression: 85, determinism: 65 } });
    reflect(draft, 1);
    expect(typesOf(draft)).toEqual(['1 lost-hope', '1 changed-goal']);
    undergo(draft, 1, 'found-weapon');
    reflect(draft, 1);
    expect(mindOf(draft, 1).outlook).toBe('take-risks');
    undergo(draft, 1, 'saved-by-food');
    undergo(draft, 1, 'saved-by-food');
    reflect(draft, 1);
    expect(draft.history.at(-1)?.reasons[0]).toMatchObject({ memory: 'saved-by-food' });
    expect(draft.history.at(-1)).toMatchObject({ type: 'found-hope' });
    expect(draft.history.at(-1)?.reasons).not.toContainEqual(expect.objectContaining({ memory: 'robbed' }));
    expect(mindOf(draft, 1).outlook).toBe('steady');
  });
});

describe('strangers and food', () => {
  const thief = { traits: { empathy: 15, determinism: 65, temptation: 85 }, nourishedUntil: 3 * HOUR } as const;

  it('is taken from a sleeper by the hungry and dishonest, who is none the wiser until later', () => {
    const draft = scene([person(1, thief), person(2, { items: [FOOD, WEAPON, FOOD], ...asleep })]);
    meet(draft, [1, 2], [1]);
    expect(typesOf(draft)).toEqual(['1 gained-modifier', '1 robbed-sleeper']);
    expect([foodOf(draft, 1), foodOf(draft, 2)]).toEqual([2, 0]);
    expect(draft.contestants[2]?.items).toEqual([WEAPON]);
    change(draft, 2, { activity: null });
    reflect(draft, 2);
    reflect(draft, 2);
    // They do not know who it was.
    expect(draft.history.slice(2)).toMatchObject([{ who: 2, type: 'robbed', with: [] }, { who: 2, type: 'gained-modifier', with: [] }]);
    expect(memoriesOf(mindOf(draft, 2))).toMatchObject([{ kind: 'robbed', who: null }]);
  });

  it('is safe with the honest, the fed, a tie, and under the eyes of a companion', () => {
    const sleeper = person(2, { items: [FOOD], ...asleep });
    const score = (changes: Changes) => weighRobbing(person(1, { ...thief, ...changes }), sleeper, 2 * HOUR).score;
    expect(score({})).toBeGreaterThan(0);
    expect(score({ traits: { empathy: 35, temptation: 0 } })).toBeLessThan(0);
    expect(score({ ...WELL_FED, items: [FOOD] })).toBeLessThan(score({}));
    const tied = scene([person(1, { ...thief, ties: [{ kind: 'rival', with: 2 }] }), sleeper]);
    meet(tied, [1, 2], [1]);
    const watched = scene([person(1, thief), sleeper, person(3)]);
    unite(watched, [2, 3]);
    meet(watched, [1, 2], [1]);
    expect([foodOf(tied, 2), foodOf(watched, 2)]).toEqual([1, 1]);
  });

  it('is never taken from the player', () => {
    const draft = scene([person(1, thief)]);
    change(draft, 0, { items: [FOOD], ...asleep });
    meet(draft, [0, 1], [1]);
    expect(foodOf(draft, 0)).toBe(1);
  });

  it('is asked for by the starving, and given or not according to character', () => {
    const ask = (empathy: number) => {
      const draft = scene([person(1, { nourishedUntil: 0 }), person(2, { traits: { empathy }, items: [FOOD, FOOD, FOOD] })]);
      meet(draft, [1, 2], [1]);
      return draft;
    };
    expect(typesOf(ask(95))[0]).toBe('2 shared-food');
    expect(foodOf(ask(95), 1)).toBe(1);
    const refused = ask(5);
    expect(typesOf(refused)[0]).toBe('2 refused-food');
    refused.history = [];
    meet(refused, [1, 2], [1]);
    expect(typesOf(refused)).not.toContain('2 refused-food');
  });
});

describe('what others did', () => {
  it('can give someone a new goal', () => {
    const rethink = (kind: 'stole-food' | 'gave-last-food', changes: Changes) => {
      const draft = scene([person(1, changes), person(2)]);
      rethinkGoal(draft, 1, kind, 2);
      return mindOf(draft, 1).goal;
    };
    const { avengeFromAggression, repayFromEmpathy } = CONFIG.lives;
    expect(rethink('stole-food', { traits: { aggression: avengeFromAggression } })).toEqual(goalOf('kill', 2));
    expect(rethink('stole-food', { traits: { aggression: avengeFromAggression - 1 } })?.kind).toBe('survive');
    expect(rethink('stole-food', { traits: { aggression: 85, determinism: 65 }, mind: { base: 'pacifist' } })?.kind).toBe('survive');
    expect(rethink('gave-last-food', { traits: { empathy: repayFromEmpathy } })).toEqual(goalOf('find', 2));
    expect(rethink('gave-last-food', { traits: { empathy: repayFromEmpathy - 1 } })?.kind).toBe('survive');
    expect(rethink('gave-last-food', { traits: { empathy: 90 }, mind: { goal: goalOf('survive', null, 'home') } })?.why).toBe('home');
  });

  it('includes telling each other what they found', () => {
    const spot = { position: { x: 1, y: 1 }, range: 3 };
    const draft = scene([
      person(1, { discovered: [4], mind: { finishedSites: [2] } }),
      person(2, { discovered: [4, 5], mind: { finishedSites: [3], foraged: [spot] } }),
      person(3, { discovered: [6] }),
    ]);
    unite(draft, [1, 2]);
    considerOthers(draft, 1);
    expect(draft.contestants[1]?.discovered).toEqual([4, 5]);
    expect(mindOf(draft, 1).finishedSites).toEqual([2, 3]);
    expect(mindOf(draft, 1).foraged).toEqual([spot]);
  });
});
