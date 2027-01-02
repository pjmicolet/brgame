import { describe, expect, it } from 'vitest';
import {
  CONFIG, createGame, encounterChoices, parseReplay, playReplay, recordAction, startReplay, step,
  type BaseKind, type DraftState, type ExperienceKind, type LivedModifier, type Mind, type Trait, type Traits,
} from '../../src/sim/index.ts';
import { concludeFight, startFight, takeFightTurn } from '../../src/sim/fight.ts';
import { unite } from '../../src/sim/groups.ts';
import { reflect, undergo } from '../../src/sim/lives.ts';
import { endViolence } from '../../src/sim/modifiers.ts';
import { qualityOf } from '../../src/sim/qualities.ts';
import { patchFighter } from '../../src/sim/sides.ts';
import { weighAttacking } from '../../src/sim/violence.ts';
import { accept } from './helpers.ts';
import { HOUR, person, scene, type Npc } from './people.ts';

const { kinds, changing: { lastsHours } } = CONFIG.experiences;
const LASTS = lastsHours * HOUR;

/** Someone of this base, with two others about. */
const withSomeone = (base: BaseKind, traits: Partial<Traits> = {}) =>
  scene([person(1, { traits, mind: { base, value: 'own-life' } }), person(2), person(3)]);
const npcIn = (draft: DraftState, id = 1) => draft.contestants[id] as Npc;
const mindIn = (draft: DraftState): Mind => npcIn(draft).mind;
const trait = (draft: DraftState, which: Trait) => qualityOf(mindIn(draft), which);
const modifiersIn = (draft: DraftState) => mindIn(draft).modifiers.map(({ kind, percent }) => ({ kind, percent }));
const impactsIn = (draft: DraftState) => mindIn(draft).experiences.map(({ impact }) => impact);
const historyIn = (draft: DraftState) => draft.history.filter(({ type }) => type === 'gained-modifier' || type === 'lost-modifier');

/** An hour apart, all by the same person. Whatever is violent, they fight off at once. */
function goThrough(draft: DraftState, ...what: ExperienceKind[]): DraftState {
  for (const kind of what) {
    draft.time += HOUR;
    undergo(draft, 1, kind, 2);
    endViolence(draft, 1, 'fought-off');
  }
  return draft;
}
const times = (count: number, kind: ExperienceKind) => Array<ExperienceKind>(count).fill(kind);

function later(draft: DraftState, ticks: number): DraftState {
  draft.time += ticks;
  reflect(draft, 1);
  return draft;
}

describe('what people go through', () => {
  it('makes two ordinary people who were alike differ', () => {
    const attacked = goThrough(withSomeone('ordinary'), ...times(3, 'attacked'));
    const helped = goThrough(withSomeone('ordinary'), ...times(3, 'helped'));
    expect(trait(attacked, 'aggression') - trait(helped, 'aggression')).toBeGreaterThanOrEqual(25);
    expect(trait(helped, 'empathy') - trait(attacked, 'empathy')).toBeGreaterThanOrEqual(25);
  });

  it('makes an ordinary person who is attacked again and again readier to attack anyone, for good', () => {
    const readiness = (draft: DraftState) => weighAttacking(draft, npcIn(draft), npcIn(draft, 3)).score;
    const draft = withSomeone('ordinary');
    const before = readiness(draft);
    later(goThrough(draft, ...times(4, 'attacked')), 3 * LASTS);
    expect(readiness(draft)).toBeGreaterThan(before);
  });

  it('leaves their traits as they were', () => {
    expect(mindIn(goThrough(withSomeone('ordinary'), 'attacked')).traits).toEqual(mindIn(withSomeone('ordinary')).traits);
  });

  it('does nothing if it is of no category', () => {
    const draft = goThrough(withSomeone('ordinary'), 'argued');
    expect(modifiersIn(draft)).toEqual([]);
    expect(historyIn(draft)).toEqual([]);
  });

  it('changes determined people less', () => {
    const impactOn = (determinism: number) => impactsIn(goThrough(withSomeone('ordinary', { determinism }), 'attacked'))[0];
    expect(impactOn(0)).toBe(60);
    expect(impactOn(100)).toBe(24);
  });
});

describe('how long it changes them', () => {
  it('is for good for an ordinary person', () => {
    expect(modifiersIn(later(goThrough(withSomeone('ordinary'), 'attacked'), 3 * LASTS))).toHaveLength(1);
  });

  it('is some days for a protector, who then is who they were', () => {
    const draft = goThrough(withSomeone('protector'), ...times(4, 'attacked'));
    expect(modifiersIn(later(draft, LASTS - 1))).toHaveLength(1);
    expect(modifiersIn(later(draft, 1))).toEqual([]);
    expect(trait(draft, 'aggression')).toBe(50);
  });

  it('starts again with the next of the same kind', () => {
    const draft = goThrough(withSomeone('protector'), 'attacked');
    draft.time += LASTS / 2;
    goThrough(draft, 'attacked');
    expect(modifiersIn(later(draft, LASTS - 1))).toHaveLength(1);
  });
});

describe('hardship', () => {
  const HUNGRY = { nourishedUntil: -100 * HOUR, items: [] };
  const starving = (base: BaseKind) => {
    const draft = withSomeone(base);
    draft.contestants[1] = { ...npcIn(draft), ...HUNGRY };
    return later(draft, 0);
  };
  const eat = (draft: DraftState) => {
    draft.contestants[1] = { ...npcIn(draft), nourishedUntil: draft.time + 24 * HOUR };
    return later(draft, 0);
  };
  const isHardPressed = (draft: DraftState, by: ExperienceKind = 'starving') =>
    mindIn(draft).modifiers.some(({ kind, cause }) => kind === 'hardship' && cause.type === 'experience' && cause.kind === by);

  it.each(['ordinary', 'protector'] as const)('lasts as long as the hunger for someone %s', (base) => {
    const draft = starving(base);
    expect(isHardPressed(draft)).toBe(true);
    expect(isHardPressed(later(draft, LASTS + HOUR))).toBe(true);
    expect(isHardPressed(eat(draft))).toBe(false);
  });

  it('comes back with the hunger, even too soon to be remembered as something new', () => {
    const draft = eat(starving('ordinary'));
    draft.contestants[1] = { ...npcIn(draft), ...HUNGRY };
    later(draft, HOUR);
    expect(isHardPressed(draft)).toBe(true);
    expect(mindIn(draft).experiences.filter(({ kind }) => kind === 'starving')).toHaveLength(1);
  });

  it('of being lonely ends in company', () => {
    const draft = goThrough(withSomeone('ordinary'), 'lonely');
    expect(isHardPressed(draft, 'lonely')).toBe(true);
    unite(draft, [1, 3]);
    expect(isHardPressed(later(draft, 0), 'lonely')).toBe(false);
  });
});

describe('more of the same category', () => {
  it('changes ordinary people more each time, unlike others', () => {
    const [first, second] = impactsIn(goThrough(withSomeone('ordinary'), 'threatened', 'threatened')) as [number, number];
    expect(second).toBeGreaterThan(first);
    const [once, again] = impactsIn(goThrough(withSomeone('pacifist', { determinism: 0 }), 'watched-attack', 'found-body'));
    expect(again).toBe(once);
  });

  it('strengthens the modifier that the same kind gave before', () => {
    const draft = goThrough(withSomeone('ordinary'), 'threatened', 'threatened');
    const [first = 0, second = 0] = impactsIn(draft);
    expect(modifiersIn(draft)).toEqual([{ kind: 'violence-fought-off', percent: first + second }]);
  });

  it.each(Object.keys(kinds) as ExperienceKind[])('never changes them by more than all of it, for %s', (kind) => {
    const draft = goThrough(withSomeone('ordinary'), ...times(25, kind));
    expect(modifiersIn(draft).every(({ percent }) => percent <= 100)).toBe(true);
  });

  it('does not drown what comes later', () => {
    const draft = goThrough(withSomeone('ordinary'), ...times(25, 'shared-food'));
    const fed = trait(draft, 'empathy');
    goThrough(draft, 'stole-food');
    expect(fed - trait(draft, 'empathy')).toBeGreaterThanOrEqual(10);
  });
});

describe('the history', () => {
  const cause = { type: 'experience', kind: 'attacked', who: 2 } as const;
  const modifier: LivedModifier = 'violence-fought-off';

  it('has what changed them, each time, and by what', () => {
    const draft = goThrough(withSomeone('protector'), 'attacked', 'attacked');
    const gained = { who: 1, type: 'gained-modifier', with: [2], modifier, cause };
    expect(historyIn(draft)).toMatchObject([gained, gained]);
  });

  it('has the end of it, and says nothing about their past', () => {
    const draft = later(goThrough(withSomeone('protector'), 'attacked'), LASTS);
    expect(historyIn(draft)).toMatchObject([{ type: 'gained-modifier' }, { type: 'lost-modifier', with: [2], modifier, cause }]);
  });
});

describe('one fight', () => {
  const attack = (draft: DraftState, ...by: number[]) => {
    for (const who of by) undergo(draft, 1, 'attacked', who);
    endViolence(draft, 1, 'fought-off');
  };
  const countedIn = (draft: DraftState) => impactsIn(draft).filter((impact) => impact > 0).length;

  it('counts once, however many blows', () => {
    const draft = withSomeone('ordinary');
    attack(draft, 2, 2, 2);
    expect(countedIn(draft)).toBe(1);
  });

  it('counts for each attacker, and for the same one another time', () => {
    const draft = withSomeone('protector', { determinism: 100 });
    attack(draft, 2, 3);
    draft.time += HOUR;
    attack(draft, 2);
    expect(countedIn(draft)).toBe(3);
  });

  it('counts once for a companion who is struck several times after joining it', () => {
    const draft = withSomeone('ordinary');
    unite(draft, [1, 3]);
    let fight = startFight(draft, 2, 3, false);
    for (let blow = 0; blow < 5; blow++) {
      draft.contestants[1] = { ...npcIn(draft), health: 100 };
      fight = takeFightTurn(draft, fight, 2, { type: 'attack', target: 1 }, []).fight;
      fight = patchFighter(fight, 2, { about: null });
    }
    concludeFight(draft, fight, { end: 'broke-off', by: 2 });
    expect(mindIn(draft).experiences.filter(({ kind }) => kind === 'attacked').length).toBeGreaterThan(1);
    expect(countedIn(draft)).toBe(1);
  });
});

describe('the death of someone', () => {
  const LOVED = { toward: 2, affection: 80, trust: 50, fear: 0 };
  const losing = (feelings: Mind['feelings'], ...what: ExperienceKind[]) => {
    const draft = scene([person(1, { mind: { feelings } }), person(2)]);
    for (const kind of what) undergo(draft, 1, kind, 2);
    return modifiersIn(draft).map(({ kind }) => kind);
  };

  it('is a loss if they were fond of them', () => {
    expect(losing([LOVED], 'death')).toEqual(['loss-grieved']);
    expect(losing([], 'death')).toEqual([]);
  });

  it('is one loss, however often they hear of it', () => {
    const draft = scene([person(1, { mind: { feelings: [LOVED] } }), person(2), person(3)]);
    undergo(draft, 1, 'killed-companion', 3, { to: 2, how: 'saw' });
    undergo(draft, 1, 'death', 2);
    undergo(draft, 1, 'found-companion-killed', null, { to: 2, how: 'saw' });
    expect(modifiersIn(draft)).toHaveLength(1);
  });
});

it('plays back the same from a replay, with what people went through', () => {
  const options = { contestants: 30, scenario: 'fight-unhurt' } as const;
  let state = createGame(1, options);
  let replay = startReplay({ commit: 'abc1234', isDirty: false }, 1, options, state);
  for (let turn = 0; turn < 30 && state.outcome === null; turn++) {
    const action = encounterChoices(state)[0] ?? ({ type: 'rest' } as const);
    state = accept(step(state, action));
    replay = recordAction(replay, action, state);
  }
  expect(state.contestants.some(({ mind }) => mind?.experiences.some(({ impact }) => impact > 0))).toBe(true);
  const parsed = parseReplay(JSON.stringify(replay));
  if (!parsed.ok) throw new Error(parsed.error);
  expect(playReplay(parsed.replay)).toMatchObject({ state });
});
