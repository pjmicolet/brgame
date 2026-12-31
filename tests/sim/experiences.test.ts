import { describe, expect, it } from 'vitest';
import { CONFIG, type ContestantId, type DraftState, type ExperienceKind } from '../../src/sim/index.ts';
import { noticeLosses, sleepThrough } from '../../src/sim/suspicion.ts';
import { unite } from '../../src/sim/groups.ts';
import { undergo } from '../../src/sim/lives.ts';
import { tellWitnesses } from '../../src/sim/melee.ts';
import { isBelievedAlive, lastTime, memoriesAbout, memoriesOf, memoriesOfKind, recall, wrongBy } from '../../src/sim/memories.ts';
import { ASLEEP, HOUR, person, scene, type Npc } from './people.ts';

const { most, mostTimes } = CONFIG.experiences;
const mindIn = (draft: DraftState, id: ContestantId = 1) => (draft.contestants[id] as Npc).mind;
const kindsRemembered = (draft: DraftState) => memoriesOf(mindIn(draft)).map(({ kind }) => kind);
const trio = () => {
  const draft = scene([person(1), person(2), person(3)]);
  unite(draft, [1, 2]);
  return draft;
};
/** The same thing happens again and again, an hour apart. */
const repeat = (draft: DraftState, times: number, kind: ExperienceKind, who: ContestantId) => {
  for (let i = 0; i < times; i++) {
    draft.time += HOUR;
    undergo(draft, 1, kind, who);
  }
};

describe('what someone lived through', () => {
  it('has an entry for each time that the same person attacked them', () => {
    const draft = trio();
    repeat(draft, 2, 'attacked', 3);
    expect(mindIn(draft).experiences).toMatchObject([
      { kind: 'attacked', who: 3, time: 3 * HOUR },
      { kind: 'attacked', who: 3, time: 4 * HOUR },
    ]);
  });

  it('is suffered unless they know of it otherwise', () => {
    const draft = trio();
    undergo(draft, 1, 'attacked', 3);
    expect(mindIn(draft).experiences).toMatchObject([{ how: 'suffered', to: null }]);
  });

  it('tells whom they saw it done to', () => {
    const draft = trio();
    tellWitnesses(draft, 2, 3, 'attacked-companion');
    expect(mindIn(draft).experiences).toMatchObject([{ kind: 'attacked-companion', who: 3, to: 2, how: 'saw' }]);
  });

  it('tells what they only heard from a witness', () => {
    const draft = scene([person(1, ASLEEP), person(2), person(3), person(4)]);
    unite(draft, [1, 2, 4]);
    sleepThrough(draft, 2);
    draft.killings = [{ victim: 2, by: 3, time: draft.time, position: { x: 40, y: 40 }, companions: [1, 4], knownTo: [3, 4], seenBy: [3, 4] }];
    noticeLosses(draft, 1);
    expect(mindIn(draft).experiences).toContainEqual(expect.objectContaining({ kind: 'killed-companion', who: 3, to: 2, how: 'told' }));
  });
});

describe('what someone remembers of it', () => {
  it('is one memory for each kind and person, with the last time', () => {
    const draft = trio();
    repeat(draft, 2, 'threatened', 3);
    undergo(draft, 1, 'threatened', 2);
    expect(memoriesOf(mindIn(draft))).toEqual([
      { kind: 'threatened', who: 3, time: 4 * HOUR, count: 2 },
      { kind: 'threatened', who: 2, time: 4 * HOUR, count: 1 },
    ]);
  });

  it('counts up to a limit, though each time is in the history', () => {
    const draft = trio();
    repeat(draft, mostTimes + 2, 'argued', 2);
    expect(memoriesOf(mindIn(draft))).toMatchObject([{ count: mostTimes }]);
    expect(mindIn(draft).experiences).toHaveLength(mostTimes + 2);
  });

  it('starts from one again after it was forgotten', () => {
    const draft = trio();
    repeat(draft, 3, 'argued', 2);
    for (let who = 3; who < 3 + most; who++) undergo(draft, 1, 'attacked', who);
    expect(kindsRemembered(draft)).not.toContain('argued');
    draft.time += 1000 * HOUR;
    undergo(draft, 1, 'argued', 2);
    expect(memoriesOf(mindIn(draft))).toHaveLength(most);
    expect(memoriesOf(mindIn(draft)).at(-1)).toMatchObject({ kind: 'argued', count: 1 });
  });

  it('is no longer that a gun was empty once it has been fired', () => {
    const draft = trio();
    undergo(draft, 1, 'saw-empty', 3);
    undergo(draft, 1, 'saw-empty', 2);
    undergo(draft, 1, 'fired-after-all', 3);
    expect(memoriesOf(mindIn(draft))).toMatchObject([{ kind: 'saw-empty', who: 2 }]);
  });
});

describe('what decisions ask about it', () => {
  it('recalls one kind of thing that one person did, and nothing for anyone else', () => {
    const draft = trio();
    repeat(draft, 2, 'threatened', 3);
    expect(recall(mindIn(draft), 'threatened', 3)).toMatchObject({ time: 4 * HOUR, count: 2 });
    expect(recall(mindIn(draft), 'threatened', 2)).toBeUndefined();
    expect(recall(mindIn(draft), 'attacked', 3)).toBeUndefined();
  });

  it('gives the last time of it', () => {
    const draft = trio();
    repeat(draft, 2, 'turned-away', 3);
    expect(lastTime(mindIn(draft), 'turned-away', 3)).toBe(4 * HOUR);
  });

  it('puts what never happened before any other time', () => {
    const draft = trio();
    undergo(draft, 1, 'turned-away', 3);
    expect(lastTime(mindIn(draft), 'turned-away', 2)).toBe(Number.NEGATIVE_INFINITY);
  });

  it('is about nobody for what they went through by themselves', () => {
    const draft = trio();
    undergo(draft, 1, 'starving');
    expect(lastTime(mindIn(draft), 'starving', null)).toBe(draft.time);
  });

  it('gathers all about one person, the latest last', () => {
    const draft = trio();
    for (const kind of ['shared-food', 'argued'] as const) undergo(draft, 1, kind, 3);
    undergo(draft, 1, 'argued', 2);
    undergo(draft, 1, 'shared-food', 3);
    expect(memoriesAbout(mindIn(draft), 3).map(({ kind }) => kind)).toEqual(['argued', 'shared-food']);
  });

  it('gathers only the given kinds about one person, and nothing if none are given', () => {
    const draft = trio();
    for (const kind of ['shared-food', 'argued'] as const) undergo(draft, 1, kind, 3);
    expect(memoriesAbout(mindIn(draft), 3, ['argued'])).toMatchObject([{ kind: 'argued' }]);
    expect(memoriesAbout(mindIn(draft), 3, [])).toEqual([]);
  });

  it('gathers some kinds whoever did it, the latest last', () => {
    const draft = trio();
    undergo(draft, 1, 'attacked', 3);
    undergo(draft, 1, 'argued', 3);
    undergo(draft, 1, 'attacked', 2);
    expect(memoriesOfKind(mindIn(draft), ['attacked', 'death']).map(({ who }) => who)).toEqual([3, 2]);
  });

  it('believes people alive until it hears of their death', () => {
    const draft = trio();
    undergo(draft, 1, 'attacked', 3);
    expect(isBelievedAlive(mindIn(draft), 3)).toBe(true);
    undergo(draft, 1, 'death', 3);
    expect(isBelievedAlive(mindIn(draft), 3)).toBe(false);
    expect(isBelievedAlive(mindIn(draft), 2)).toBe(true);
  });

  it('holds a wrong against whoever did it, but not a mere quarrel', () => {
    const draft = trio();
    undergo(draft, 1, 'argued', 2);
    undergo(draft, 1, 'stole-food', 3);
    expect(wrongBy(mindIn(draft), 2)).toBeUndefined();
    expect(wrongBy(mindIn(draft), 3)).toMatchObject({ kind: 'stole-food' });
  });

  it('no longer knows what was forgotten, though it is in the history', () => {
    const draft = trio();
    undergo(draft, 1, 'turned-away', 2);
    for (let who = 3; who < 3 + most; who++) undergo(draft, 1, 'attacked', who);
    expect(mindIn(draft).experiences[0]).toMatchObject({ kind: 'turned-away', who: 2 });
    expect(recall(mindIn(draft), 'turned-away', 2)).toBeUndefined();
  });
});
