import { describe, expect, it, vi } from 'vitest';
import { CONFIG, type BaseKind, type Mind } from '../../src/sim/index.ts';
import { fromPast } from '../../src/sim/character.ts';
import { setUpGame } from '../../src/sim/game.ts';
import { fromValue } from '../../src/sim/judge.ts';
import { reflect } from '../../src/sim/lives.ts';
import { MODIFIER_TEXTS } from '../../src/sim/modifier-texts.ts';
import { WORKPLACES } from '../../src/sim/past-texts.ts';
import { qualityOf, refusesToKill } from '../../src/sim/qualities.ts';
import type { Modifier } from '../../src/sim/types.ts';
import { seedsBelow } from './games.ts';
import { ORDINARY, person, scene } from './people.ts';

// Making islands is what takes long, and who is on one doesn't depend on it.
vi.mock('../../src/sim/island.ts', async (load) => {
  const island = (await load<typeof import('../../src/sim/island.ts')>()).generateIsland(0);
  return { generateIsland: () => island };
});

const runs = seedsBelow(100).map((seed) => setUpGame(seed).contestants.slice(1).map(({ mind }) => mind as Mind));
const counts = (mindsOf: (mind: Mind) => boolean) => runs.map((minds) => minds.filter(mindsOf).length);
const mean = (values: readonly number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;

describe('the people of a run', () => {
  it.each(Object.entries(CONFIG.bases).filter(([, { number }]) => number.max > 0))('has its number of the base %s', (base, { number }) => {
    const found = counts((mind) => mind.base === base);
    expect(Math.min(...found)).toBe(number.min);
    expect(Math.max(...found)).toBe(number.max);
  });

  it('is ordinary for the rest, of whom the killers are taken', () => {
    expect(mean(counts(({ base }) => base === 'ordinary' || base === 'killer'))).toBeCloseTo(15, -1);
    expect(counts(({ base }) => base === 'killer').every((number) => number >= 1 && number <= 3)).toBe(true);
  });

  it('has the same mixture with fewer people', () => {
    const few = seedsBelow(200).flatMap((seed) => setUpGame(seed, { contestants: 11 }).contestants.slice(1));
    const share = (base: BaseKind) => few.filter(({ mind }) => mind?.base === base).length / few.length;
    expect(share('protector')).toBeCloseTo(7 / 49, 1);
    expect(share('pacifist')).toBeCloseTo(3 / 49, 1);
  });

  it('has about five who refuse to kill, and no killer among them', () => {
    expect(mean(counts(refusesToKill))).toBeGreaterThan(4);
    expect(mean(counts(refusesToKill))).toBeLessThan(6);
    expect(Math.max(...counts((mind) => mind.base === 'killer' && refusesToKill(mind)))).toBe(0);
  });
});

describe('modifiers from the past', () => {
  const minds = runs.flat();

  it('are at most two, with the past as their cause', () => {
    for (const { modifiers } of minds) {
      expect(modifiers.length).toBeLessThanOrEqual(2);
      expect(modifiers.every(({ cause, until }) => cause.type === 'past' && until === null)).toBe(true);
    }
    expect(minds.some(({ modifiers }) => modifiers.length === 2)).toBe(true);
  });

  it('fit what the past says', () => {
    const plain = (text: string) => text.replace(/\{\w+\}|\b(his|her|him|he|she)\b/g, '_');
    for (const { modifiers, past } of minds) {
      for (const { kind, cause } of modifiers) {
        if (cause.type !== 'past') continue;
        if (cause.told === 'job') expect(WORKPLACES.flat()).toContainEqual(expect.objectContaining({ text: past.job, gives: kind }));
        else expect(MODIFIER_TEXTS[kind as keyof typeof MODIFIER_TEXTS].map(({ text }) => plain(text))).toContain(plain(past.belief));
      }
    }
  });

  it('all turn up', () => {
    const jobs = WORKPLACES.flat().flatMap(({ gives }) => gives ?? []);
    const found = new Set(minds.flatMap(({ modifiers }) => modifiers.map(({ kind }) => kind)));
    expect([...found].sort()).toEqual([...new Set([...jobs, ...Object.keys(CONFIG.modifiers.drawn)])].sort());
  });
});

describe('what someone is like', () => {
  const mindWith = (...modifiers: Modifier[]) => person(1, { mind: { base: 'ordinary', modifiers } }).mind;
  const QUALITIES = ['empathy', 'aggression', 'determinism', 'temptation', 'honesty'] as const;
  const qualitiesOf = (mind: Mind) => Object.fromEntries(QUALITIES.map((quality) => [quality, qualityOf(mind, quality)]));

  it('changes with a modifier, while the traits stay', () => {
    const nurse = mindWith(fromPast('nurse', 'job'));
    expect(qualityOf(nurse, 'empathy')).toBe(70);
    expect(nurse.traits).toEqual(ORDINARY);
  });

  it('is less honest for a liar, and otherwise the same', () => {
    expect(qualitiesOf(mindWith(fromPast('liar', 'belief')))).toEqual({ ...ORDINARY, honesty: 25 });
  });

  it('depends on how strong a modifier is, and on all of them together', () => {
    const half = { ...fromPast('nurse', 'job'), percent: 50 };
    expect(qualityOf(mindWith(half), 'empathy')).toBe(60);
    expect(qualityOf(mindWith(half, fromPast('betrayed', 'belief')), 'empathy')).toBe(40);
  });

  it('stays from 0 to 100', () => {
    const nurses = Array<Modifier>(4).fill(fromPast('nurse', 'job'));
    expect(qualityOf(mindWith(...nurses), 'empathy')).toBe(100);
    expect(qualityOf(mindWith(...Array<Modifier>(4).fill(fromPast('betrayed', 'belief'))), 'empathy')).toBe(0);
  });

  it('includes honesty, which follows from empathy and temptation', () => {
    const honesty = (empathy: number, temptation: number) => qualityOf(person(1, { traits: { empathy, temptation } }).mind, 'honesty');
    expect(honesty(50, 50)).toBe(50);
    expect(honesty(70, 50)).toBe(62);
    expect(honesty(50, 70)).toBe(36);
  });

  it('refuses to kill by nature or through a modifier', () => {
    expect(refusesToKill(mindWith())).toBe(false);
    expect(refusesToKill(mindWith(fromPast('refuses-to-kill', 'belief')))).toBe(true);
    expect(refusesToKill({ base: 'pacifist', modifiers: [] })).toBe(true);
  });

  it('counts a refusal to kill in place of a value', () => {
    const rules = { values: { family: 1, fairness: 2, 'own-life': 3 }, refusesToKill: 40 };
    expect(fromValue(mindWith(), rules)).toEqual({ points: 1, reason: { type: 'value', value: 'family' } });
    expect(fromValue(mindWith(fromPast('refuses-to-kill', 'belief')), rules)).toEqual({ points: 40, reason: { type: 'refuses-to-kill' } });
  });
});

describe('a modifier with an end', () => {
  const cause = { type: 'experience', kind: 'robbed', who: 2 } as const;
  const UNTIL = 3 * 3600;
  const after = (time: number) => {
    const suffered = { ...fromPast('violence-given-in-to', 'belief'), cause, until: UNTIL };
    const draft = { ...scene([person(1, { mind: { modifiers: [fromPast('nurse', 'job'), suffered] } }), person(2)]), time };
    reflect(draft, 1);
    return { kinds: draft.contestants[1]?.mind?.modifiers.map(({ kind }) => kind), history: draft.history };
  };

  it('is lost then, and the history says what had caused it', () => {
    const { kinds, history } = after(UNTIL);
    expect(kinds).toEqual(['nurse']);
    expect(history).toContainEqual(expect.objectContaining({ who: 1, type: 'lost-modifier', with: [2], modifier: 'violence-given-in-to', cause }));
  });

  it('is in force until then', () => {
    expect(after(UNTIL - 1).kinds).toEqual(['nurse', 'violence-given-in-to']);
  });
});
