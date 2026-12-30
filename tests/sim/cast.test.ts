import { describe, expect, it } from 'vitest';
import { CONFIG, type Contestant, type Mind, type TieKind } from '../../src/sim/index.ts';
import { TRAITS, temperamentOf } from '../../src/sim/character.ts';
import { setUpGame } from '../../src/sim/game.ts';
import { FAMILY_NAMES, GIVEN_NAMES } from '../../src/sim/names.ts';

const SEEDS = 200;
const { minAge, maxAge, partnerAgeGap, siblingAgeGap, parentAgeGap } = CONFIG.cast;
const casts = Array.from({ length: SEEDS }, (_, seed) => setUpGame(seed).contestants);
const npcs = casts.flatMap(([, ...rest]) => rest);
const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;

describe('the cast', () => {
  it('is 50 adults of mixed age and sex, with whole and sensible numbers', () => {
    for (const cast of casts) {
      expect(cast).toHaveLength(50);
      const women = cast.filter(({ sex }) => sex === 'female').length;
      expect(women).toBeGreaterThan(10);
      expect(women).toBeLessThan(40);
    }
    for (const { age, health, maxHealth, stats } of npcs) {
      expect(Number.isInteger(age) && age >= minAge && age <= maxAge).toBe(true);
      expect(Number.isInteger(maxHealth) && health === maxHealth && health > 50).toBe(true);
      expect(Object.values(stats).every((s) => Number.isInteger(s) && s >= 1 && s <= 10)).toBe(true);
    }
    expect(minAge).toBe(18);
    expect(new Set(npcs.map(({ age }) => age)).size).toBeGreaterThan(40);
  });

  it('trades health for skill with age', () => {
    const young = npcs.filter(({ age }) => age < 30);
    const old = npcs.filter(({ age }) => age > 55);
    const skill = ({ stats }: Contestant) => stats.conversation + stats.fighting + stats.survival;
    expect(mean(young.map((c) => c.maxHealth))).toBeGreaterThan(mean(old.map((c) => c.maxHealth)) + 15);
    expect(mean(old.map(skill))).toBeGreaterThan(mean(young.map(skill)) + 5);
  });

  it('has names that fit and never repeat in full', () => {
    for (const names of [...Object.values(GIVEN_NAMES), FAMILY_NAMES]) {
      expect(new Set(names).size).toBe(names.length);
      expect(names.length).toBeGreaterThanOrEqual(CONFIG.cast.size);
    }
    for (const [player, ...rest] of casts) {
      expect(player?.name).toEqual(CONFIG.contestant.name);
      const full = rest.map(({ name }) => `${name.given} ${name.family}`);
      expect(new Set(full).size).toBe(rest.length);
      for (const { name, sex } of rest) expect(GIVEN_NAMES[sex]).toContain(name.given);
    }
  });

  it('gives a character to every NPC and none to the player', () => {
    for (const [player, ...rest] of casts) {
      expect(player?.mind).toBeNull();
      expect(rest.every(({ mind }) => mind !== null)).toBe(true);
    }
    const minds = npcs.map(({ mind }) => mind as Mind);
    const { min, max } = CONFIG.character.traits;
    for (const trait of TRAITS) {
      const values = minds.map(({ traits }) => traits[trait]);
      expect(Math.abs(mean(values) - (min + max) / 2), trait).toBeLessThan(2);
      expect(values.every((v) => Number.isInteger(v) && v >= min && v <= max)).toBe(true);
    }
    const share = <T>(pick: (mind: Mind) => T, least: number) => {
      const values = minds.map(pick);
      for (const value of new Set(values)) {
        expect(values.filter((v) => v === value).length / values.length, String(value)).toBeGreaterThan(least);
      }
      return new Set(values).size;
    };
    expect(share(({ value }) => value, 0.2)).toBe(4);
    expect(share(({ traits }) => temperamentOf(traits), 0.2)).toBe(3);
    expect(share(({ goal }) => goal.kind, 0.01)).toBe(8);
  });

  it('gives goals about someone only to those who are tied to them, and otherwise by character', () => {
    for (const { mind, ties } of npcs) {
      const target = mind?.goal.target ?? null;
      const isAboutSomeone = mind?.goal.kind === 'protect' || mind?.goal.kind === 'score';
      expect(target !== null).toBe(isAboutSomeone);
      if (target !== null) expect(ties.map((tie) => tie.with)).toContain(target);
    }
    const generosity = (kind: string) =>
      mean(npcs.filter(({ mind }) => mind?.goal.kind === kind).map(({ mind }) => mind?.traits.generous ?? 0));
    expect(generosity('survive')).toBeLessThan(generosity('truth') - 10);
  });

  it('works with any smaller number', () => {
    for (let contestants = 1; contestants < 10; contestants++) {
      expect(setUpGame(5, { contestants }).contestants).toHaveLength(contestants);
    }
  });
});

describe('ties', () => {
  /** Each pair once. */
  const pairs = casts.flatMap((cast) =>
    cast.flatMap((a) =>
      a.ties
        .filter((tie) => tie.with > a.id)
        .map((tie) => ({ kind: tie.kind, a, b: cast[tie.with] as Contestant })),
    ),
  );
  const ofKind = (...kinds: TieKind[]) => pairs.filter(({ kind }) => kinds.includes(kind));
  const gap = ({ a, b }: { a: Contestant; b: Contestant }) => Math.abs(a.age - b.age);

  it('are always mutual, with the same kind, and never with the player or oneself', () => {
    for (const cast of casts) {
      expect(cast[0]?.ties).toEqual([]);
      for (const { id, ties } of cast) {
        for (const tie of ties) {
          expect([0, id]).not.toContain(tie.with);
          expect(cast[tie.with]?.ties).toContainEqual({ kind: tie.kind, with: id });
        }
      }
    }
  });

  it('link about a third of the NPCs, mostly in pairs and sometimes in threes', () => {
    for (const [, ...rest] of casts) {
      const tied = rest.filter(({ ties }) => ties.length > 0).length;
      expect(tied).toBe(Math.round((49 * CONFIG.cast.tiedPercent) / 100));
      expect(rest.every(({ ties }) => ties.length <= 2)).toBe(true);
      expect(rest.every(({ ties }) => new Set(ties.map(({ kind }) => kind)).size <= 1)).toBe(true);
    }
    const inPairs = npcs.filter(({ ties }) => ties.length === 1).length;
    const inThrees = npcs.filter(({ ties }) => ties.length === 2).length;
    expect(inThrees).toBeGreaterThan(0);
    expect(inPairs).toBeGreaterThan(inThrees);
  });

  it('come in every kind', () => {
    for (const { type } of CONFIG.cast.tieKinds) expect(ofKind(type).length, type).toBeGreaterThan(50);
  });

  it('have plausible ages, and a shared name within families', () => {
    for (const pair of ofKind('family')) {
      const years = gap(pair);
      const isParent = years >= parentAgeGap.min && years <= parentAgeGap.max;
      expect(years <= siblingAgeGap || isParent, `${years} years`).toBe(true);
      expect(pair.a.name.family).toBe(pair.b.name.family);
    }
    for (const pair of ofKind('partner', 'ex')) expect(gap(pair)).toBeLessThanOrEqual(partnerAgeGap);
  });

  it('come with feelings that suit the tie, but are not the same on both sides', () => {
    const feelings = (kind: TieKind) =>
      ofKind(kind).map(({ a, b }) => [a, b].map((me, i) => {
        const other = i === 0 ? b : a;
        return me.mind?.feelings.find(({ toward }) => toward === other.id)?.affection ?? Number.NaN;
      }) as [number, number]);
    const typical = (kind: TieKind) => mean(feelings(kind).flat());
    expect(typical('partner')).toBeGreaterThan(typical('coworker') + 30);
    expect(typical('coworker')).toBeGreaterThan(typical('rival') + 30);
    expect(mean(feelings('friend').map(([one, two]) => Math.abs(one - two)))).toBeGreaterThan(10);
  });
});
