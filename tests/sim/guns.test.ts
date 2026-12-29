import { describe, expect, it } from 'vitest';
import { CONFIG, isShooter, type Contestant, type Item } from '../../src/sim/index.ts';
import { strike, type Blow, type FirstBlow } from '../../src/sim/blows.ts';
import { startFight, takeFightTurn } from '../../src/sim/fight.ts';
import { createItem, type PlainItemType } from '../../src/sim/items.ts';
import { createRng } from '../../src/sim/rng.ts';
import type { GameEvent } from '../../src/sim/types.ts';
import { bestWeapon, worth } from '../../src/sim/violence.ts';
import { person, scene, type Changes } from './people.ts';

const { guns, shots, weapons, gunMostDamagePercent, mostDamagePercent } = CONFIG.fighting;
const GUNS = ['pistol', 'automatic'] as const;
const TRIES = 4000;

const loaded = (type: PlainItemType, left?: number): Item => {
  const item = createItem(type);
  return left === undefined ? item : { ...item, shots: left };
};
const withSkill = (fighting: number) => ({ stats: { conversation: 5, fighting, survival: 5 } });

/** The first turn with this weapon, and the shots left after it. */
function strikeOnce(item: Item, seed: number, attacker: Changes = {}, victim: Changes = {}, firstBlow: FirstBlow | null = null) {
  const draft = scene([person(1, { ...attacker, items: [item] }), person(2, victim)]);
  draft.rng = createRng(seed, 0);
  const blow = strike(draft, 1, 2, item.type, firstBlow);
  return { blow, left: draft.contestants[1]?.items[0]?.shots };
}

const strikes = (item: Item, attacker?: Changes, victim?: Changes, firstBlow?: FirstBlow): Blow[] =>
  Array.from({ length: TRIES }, (_, seed) => strikeOnce(item, seed, attacker, victim, firstBlow).blow);

const percentOf = (blows: readonly Blow[], test: (blow: Blow) => boolean) => (100 * blows.filter(test).length) / blows.length;
const isHit = ({ result }: Blow) => result !== 'missed';
const isCritical = (blow: Blow) => blow.isCritical === true;

describe('a gun in ordinary hands', () => {
  it('mostly misses, but a hit is usually critical', () => {
    const blows = strikes(loaded('pistol'));
    expect(Math.abs(percentOf(blows, isHit) - weapons.pistol.hit)).toBeLessThan(3);
    expect(Math.abs(percentOf(blows.filter(isHit), isCritical) - guns.pistol.criticalPercent)).toBeLessThan(5);
  });

  it('gives each bullet of a burst a chance of its own', () => {
    const blows = strikes(loaded('automatic'));
    const bullets = blows.reduce((sum, { hits }) => sum + (hits ?? 0), 0);
    expect(Math.abs((100 * bullets) / (TRIES * guns.automatic.burst) - weapons.automatic.hit)).toBeLessThan(2);
    expect(new Set(blows.map(({ hits }) => hits))).toEqual(new Set([0, 1, 2, 3]));
    expect(blows.every((blow) => isHit(blow) === (blow.hits ?? 0) > 0)).toBe(true);
    expect(percentOf(blows, isHit)).toBeLessThan(60);
  });

  it.each(GUNS)('hits more often with a %s the better the shot', (type) => {
    const [poor, usual, good] = [2, 5, 9].map((skill) => percentOf(strikes(loaded(type), withSkill(skill)), isHit)) as [number, number, number];
    expect(poor).toBeLessThan(usual);
    expect(usual).toBeLessThan(good);
  });
});

describe('one turn with a gun', () => {
  it.each(GUNS)('never kills someone healthy, even with a %s in the best hands', (type) => {
    for (const firstBlow of [undefined, 'critical'] as const) {
      const damages = strikes(loaded(type), withSkill(10), withSkill(1), firstBlow).map(({ damage }) => damage);
      expect(Math.max(...damages)).toBe(gunMostDamagePercent);
    }
    expect(gunMostDamagePercent).toBeLessThan(100);
  });

  it('is limited like any other blow once the gun is empty', () => {
    const blows = strikes(loaded('automatic', 0), withSkill(10), withSkill(1));
    expect(Math.max(...blows.map(({ damage }) => damage))).toBeLessThanOrEqual(mostDamagePercent);
    expect(blows.some((blow) => isCritical(blow) || blow.isEmpty || blow.hits !== undefined)).toBe(false);
  });
});

describe('a burst', () => {
  it.each([
    [shots.automatic, shots.automatic - 3, false],
    [4, 1, false],
    [3, 0, true],
    [2, 0, true],
    [1, 0, true],
  ])('with %i shots left leaves %i', (before, after, isEmpty) => {
    const { blow, left } = strikeOnce(loaded('automatic', before), 1);
    expect(left).toBe(after);
    expect(blow.isEmpty).toBe(isEmpty);
  });

  it('cannot hit more often than there were shots', () => {
    const most = (left: number) => Math.max(...strikes(loaded('automatic', left)).map(({ hits }) => hits ?? 0));
    expect(most(3)).toBe(3);
    expect(most(2)).toBe(2);
  });

  it('is told as one event, with the number of hits', () => {
    const draft = scene([person(1, { items: [loaded('automatic')] })]);
    const events: GameEvent[] = [];
    takeFightTurn(draft, startFight(draft, 1, 0, false), 1, { type: 'attack' }, events);
    expect(events).toEqual([expect.objectContaining({ type: 'struck', weapon: 'automatic', hits: expect.any(Number) })]);
  });

  it('is the only thing that counts its hits', () => {
    for (const type of ['pistol', 'crossbow', 'knife'] as const) {
      expect(strikeOnce(loaded(type), 1).blow).not.toHaveProperty('hits');
    }
  });
});

describe('what a weapon is worth', () => {
  const worthOf = (item: Item) => worth([item], item.type);

  it('is the damage it does in a turn', () => {
    for (const type of ['pistol', 'automatic', 'crossbow', 'axe', 'knife'] as const) {
      const average = strikes(loaded(type)).reduce((sum, { damage }) => sum + damage, 0) / TRIES;
      const expected = worthOf(loaded(type)) / 100;
      expect(Math.abs(average - expected) / expected).toBeLessThan(0.1);
    }
  });

  it('puts the automatic first, and a pistol before any blade', () => {
    const order = (['automatic', 'pistol', 'axe', 'knife', 'fork'] as const).map((type) => worthOf(loaded(type)));
    expect([...order].sort((a, b) => b - a)).toEqual(order);
  });

  it('falls with the last bullets of an automatic, until a knife is better', () => {
    const best = (left: number) => bestWeapon(person(1, { items: [loaded('automatic', left), loaded('knife')] }) as Contestant);
    expect([3, 2, 1, 0].map(best)).toEqual(['automatic', 'automatic', 'knife', 'knife']);
  });
});

it('knows what fires shots', () => {
  expect((['pistol', 'automatic', 'crossbow', 'knife', 'torch', null] as const).map(isShooter)).toEqual([true, true, true, false, false, false]);
});
