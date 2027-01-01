import { describe, expect, it } from 'vitest';
import {
  companionsView, encounterChoices, encounterView, step,
  type Contestant, type DraftState, type EncounterAction, type GameState, type Item,
} from '../../src/sim/index.ts';
import { openThreat } from '../../src/sim/encounters/threat-opening.ts';
import { unite } from '../../src/sim/groups.ts';
import { createItem, type PlainItemType } from '../../src/sim/items.ts';
import { undergo } from '../../src/sim/lives.ts';
import { weaponSeenOn } from '../../src/sim/violence.ts';
import { giveWarning, looksNow } from '../../src/sim/warnings.ts';
import { deepFreeze, playerOf } from './helpers.ts';
import { linesOf, person, scene, STILL, talking, until, type Changes } from './people.ts';

const MEEK: Changes = { ...STILL, traits: { aggression: 30, determinism: 0 } };
const items = (...types: PlainItemType[]) => types.map((type) => createItem(type));
const gun = (type: 'pistol' | 'automatic', isLoaded: boolean): Item => (isLoaded ? createItem(type) : { ...createItem(type), shots: 0 });

const before = {
  watched: { stage: 'spotted', isWatched: true },
  'face to face': { stage: 'face-off', isWatched: false },
} as const;

function meeting(carried: Item[], how: keyof typeof before): DraftState {
  const draft = scene([person(1, { ...MEEK, items: carried })]);
  draft.encounter = { other: 1, ...before[how], cameToTalk: false, asked: [], fight: null };
  return draft;
}
const facing = (carried: Item[]) => meeting(carried, 'face to face');
function threatened(carried: Item[]): DraftState {
  const draft = facing(carried);
  openThreat(draft, 1, { demand: 'food', reasons: [] });
  return draft;
}

/** What the player sees and can do, from watching them to being threatened. */
function course(carried: Item[]) {
  const talk = talking([person(1, { ...MEEK, items: carried })]);
  return [meeting(carried, 'watched'), facing(carried), talk, threatened(carried)].map((state) => ({
    weapon: encounterView(state)?.weapon,
    choices: encounterChoices(state),
  }));
}
const weaponsOf = (carried: Item[]) => course(carried).map(({ weapon }) => weapon);

describe('the weapon that the player sees on someone', () => {
  const others: Record<string, Item[]> = { nothing: [], 'a knife': items('knife'), 'a crossbow': items('crossbow') };

  for (const [name, more] of Object.entries(others)) {
    it(`is their gun all along, loaded or empty, next to ${name}`, () => {
      const empty = [...more, gun('pistol', false)];
      expect(course(empty)).toEqual(course([...more, gun('pistol', true)]));
      expect(weaponsOf(empty)).toEqual(['pistol', 'pistol', 'pistol', 'pistol']);
    });
  }

  it('does not tell which of two guns is loaded', () => {
    const both = (isPistolLoaded: boolean, isAutomaticLoaded: boolean) =>
      course([gun('pistol', isPistolLoaded), gun('automatic', isAutomaticLoaded)]);
    expect(both(true, false)).toEqual(both(true, true));
    expect(both(false, true)).toEqual(both(true, true));
  });

  it('is their best one without a gun, and none on the unarmed', () => {
    expect(weaponsOf(items('fork', 'knife'))).toEqual(['knife', 'knife', 'knife', 'knife']);
    expect(weaponsOf([])).toEqual(['none', 'none', 'none', 'none']);
  });

  it('is an empty gun on a companion too', () => {
    const draft = scene([person(1, { ...STILL, items: [gun('pistol', false)] })]);
    unite(draft, [0, 1]);
    expect(companionsView(draft)[0]?.weapon).toBe('pistol');
  });
});

describe('whoever has seen a gun click', () => {
  const seenBy = (carried: Item[]) => {
    const draft = scene([person(1), person(2, { items: carried })]);
    undergo(draft, 1, 'saw-empty', 2);
    return weaponSeenOn(draft.contestants[1] as Contestant, draft.contestants[2] as Contestant);
  };

  it('no longer counts it as a weapon', () => {
    expect(seenBy([gun('pistol', false)])).toBeNull();
    expect(seenBy([gun('pistol', false), ...items('knife')])).toBe('knife');
  });
});

describe('demanding the weapon that is seen', () => {
  const DEMAND: EncounterAction = { type: 'demand-weapon' };

  it('gets the gun, even if it is empty and they have a knife as well', () => {
    for (const more of [[], items('knife')]) {
      const draft = facing([...more, gun('pistol', false)]);
      draft.contestants[0] = { ...playerOf(draft), items: items('automatic') };
      const { events } = until(deepFreeze(draft) as GameState, DEMAND, (_, all) =>
        all.some((event) => event.type === 'threat-answered' && event.answer === 'gave-weapon'));
      expect(events).toContainEqual(expect.objectContaining({ answer: 'gave-weapon', items: [gun('pistol', false)] }));
    }
  });
});

describe('knowing someone by what others say of their weapon', () => {
  /** The player was told of them while their gun was in one state, and meets them with it in another. */
  function told(wasLoaded: boolean, isLoaded: boolean): DraftState {
    const draft = facing([gun('pistol', isLoaded), ...items('knife')]);
    const hunter = person(1, { items: [gun('pistol', wasLoaded), ...items('knife')] });
    const position = { x: 0, y: 0 };
    draft.inquiries = [{ by: 1, about: 0, asked: 1, time: draft.time, answer: 'refused', hasTold: false, position, heardBy: [], looks: looksNow(draft, hunter) }];
    giveWarning(draft, 1, 0);
    return draft;
  }

  it('works whether their gun is loaded or empty, then and now', () => {
    for (const wasLoaded of [true, false]) {
      for (const isLoaded of [true, false]) {
        const draft = told(wasLoaded, isLoaded);
        expect(draft.warnings[0]?.told.weapon).toBe('pistol');
        expect(encounterView(draft)?.warnedOf).toEqual([{ id: 0, isSure: false }]);
      }
    }
  });

  it('still works while they fight with something else in hand', () => {
    const result = step(deepFreeze(told(false, false)) as GameState, { type: 'attack' });
    expect(result.ok && encounterView(result.state)).toMatchObject({ stage: 'fight', weapon: 'knife', warnedOf: [{ id: 0, isSure: false }] });
  });
});

describe("the player's own empty gun", () => {
  it('is a weapon to those the player talks to', () => {
    const lines = linesOf(talking([person(1, MEEK)], { items: [gun('pistol', false)] }));
    expect(lines).toContain('lower-weapon');
    expect(lines).not.toContain('show-hands');
  });
});
