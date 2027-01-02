import { describe, expect, it } from 'vitest';
import {
  step,
  type Contestant, type ContestantId, type DraftState, type EncounterAction, type Fight, type GameEvent, type GameState, type Mind, type Site, type Trait,
} from '../../src/sim/index.ts';
import { concludeFight, startFight } from '../../src/sim/fight.ts';
import { breakOffFlight, dropFlight, flightOf, getAway } from '../../src/sim/getaway.ts';
import { unite } from '../../src/sim/groups.ts';
import { HOSPITAL_ROOMS } from '../../src/sim/hospital.ts';
import { createItem, type PlainItemType } from '../../src/sim/items.ts';
import { undergo } from '../../src/sim/lives.ts';
import { goalOf } from '../../src/sim/staging/basics.ts';
import type { Ending } from '../../src/sim/moves.ts';
import { placeOfSite } from '../../src/sim/places.ts';
import { qualityOf } from '../../src/sim/qualities.ts';
import { kill } from '../../src/sim/run.ts';
import { patchFighter } from '../../src/sim/sides.ts';
import { helpOut, takeFood } from '../../src/sim/social/food.ts';
import { accept, soloGame } from './helpers.ts';
import { ASLEEP, HOUR, person, scene, STILL, talking, until, type Changes, type Npc } from './people.ts';

/** In every scene, 2 does something to 1, or to 3 before the eyes of 1. */

const mindIn = (state: GameState, id: ContestantId = 1) => (state.contestants[id] as Npc).mind;
const modifiersIn = (state: GameState, id?: ContestantId) => mindIn(state, id).modifiers.map(({ kind }) => kind);
const change = (mind: Mind, trait: Trait) => qualityOf(mind, trait) - qualityOf({ ...mind, modifiers: [] }, trait);
const carrying = (...types: PlainItemType[]) => ({ items: types.map((type) => createItem(type)) });
const three = (me: Changes = {}): DraftState => scene([person(1, me), person(2), person(3)]);

describe('an attack', () => {
  const fight = (draft: DraftState, ending: Ending): DraftState => {
    concludeFight(draft, startFight(draft, 2, 1, false), ending);
    return draft;
  };

  it('changes nobody before it is over', () => {
    const draft = three();
    startFight(draft, 2, 1, false);
    expect(modifiersIn(draft)).toEqual([]);
  });

  it('makes those who fight it off readier to fight, and more determined', () => {
    const draft = fight(three(), { end: 'broke-off', by: 2 });
    expect(modifiersIn(draft)).toEqual(['violence-fought-off']);
    expect(change(mindIn(draft), 'aggression')).toBeGreaterThan(0);
    expect(change(mindIn(draft), 'determinism')).toBeGreaterThan(0);
  });

  it('makes those who run less of both', () => {
    const draft = fight(three(), { end: 'flight', by: 1 });
    expect(modifiersIn(draft)).toEqual(['violence-given-in-to']);
    expect(change(mindIn(draft), 'aggression')).toBeLessThan(0);
    expect(change(mindIn(draft), 'determinism')).toBeLessThan(0);
  });

  it.each<[string, Ending, string]>([
    ['the attacker runs', { end: 'flight', by: 2 }, 'violence-fought-off'],
    ['they ask for peace', { end: 'truce', by: 1 }, 'violence-given-in-to'],
    ['the attacker asks for peace', { end: 'truce', by: 2 }, 'violence-fought-off'],
  ])('is settled by who gave in, if %s', (_, ending, modifier) => {
    expect(modifiersIn(fight(three(), ending))).toContain(modifier);
  });

  it('is settled for each of several people by what they did themselves', () => {
    const draft = three();
    unite(draft, [1, 3]);
    let melee: Fight = startFight(draft, 2, 1, false);
    undergo(draft, 3, 'attacked', 2);
    melee = patchFighter(melee, 3, { out: { how: 'fled', at: 1 } });
    concludeFight(draft, melee, { end: 'broke-off', by: 2 });
    expect(modifiersIn(draft)).toContain('violence-fought-off');
    expect(modifiersIn(draft, 3)).toContain('violence-given-in-to');
  });
});

describe('a chase', () => {
  const chased = (): DraftState => {
    const draft = three();
    const fight = startFight(draft, 2, 1, false);
    draft.flights = [{ runner: 1, from: 2, since: draft.time, pursuer: 2, rooms: 0, reasons: [] }];
    concludeFight(draft, fight, { end: 'flight', by: 1 });
    return draft;
  };

  it('leaves it open how it ends', () => {
    expect(modifiersIn(chased())).toEqual([]);
  });

  it('counts as running once they are away', () => {
    const draft = chased();
    dropFlight(draft, 1);
    expect(modifiersIn(draft)).toEqual(['violence-given-in-to']);
  });

  it('counts as running once they leave the hospital to get away from someone else', () => {
    const draft = chased();
    const { map, sites } = soloGame(1);
    const hospital = sites.find(({ kind }) => kind === 'hospital') as Site;
    Object.assign(draft, { map, sites });
    const location = { place: placeOfSite(hospital), room: HOSPITAL_ROOMS.indexOf('entrance-hall') };
    draft.contestants = draft.contestants.map((one) => ({ ...one, position: hospital.position, location }));
    getAway(draft, 1, 3, 'flee');
    expect(draft.contestants[1]?.activity?.action).toEqual({ type: 'flee', room: 'outside' });
    expect(flightOf(draft, 1)).toBeUndefined();
    expect(modifiersIn(draft)).toEqual(['violence-given-in-to']);
  });

  it('counts once, together with the fight after they are caught', () => {
    const draft = chased();
    breakOffFlight(draft, 1);
    draft.time += HOUR / 60;
    concludeFight(draft, startFight(draft, 2, 1, false), { end: 'broke-off', by: 1 });
    expect(modifiersIn(draft)).toEqual(['violence-fought-off']);
    expect(mindIn(draft).experiences.filter(({ impact }) => impact > 0)).toHaveLength(1);
  });
});

describe('a threat', () => {
  const answered = (me: Changes, how: string, weapon: PlainItemType = 'pistol'): GameState => {
    const start = talking([person(1, { ...STILL, ...carrying('bread'), ...me })], carrying(weapon));
    const isAnswer = (event: GameEvent) => event.type === 'threat-answered' && event.answer === how;
    return until(start, { type: 'demand-food' }, (_, events) => events.some(isAnswer)).state;
  };
  const gaveWay = ['violence-given-in-to', 'violence-given-in-to'];
  const STUBBORN: Changes = { traits: { aggression: 60, determinism: 100 } };

  it('makes those who hand over what was asked give way, and the robbery as well', () => {
    expect(modifiersIn(answered({ traits: { aggression: 30, determinism: 0 } }, 'gave-food'))).toEqual(gaveWay);
  });

  it('is fought off by standing firm', () => {
    expect(modifiersIn(answered(STUBBORN, 'refused', 'pot-lid'))).toEqual(['violence-fought-off']);
  });

  it('that they answer with an attack is settled by how the fight ends', () => {
    const vengeful: Changes = { ...carrying('bread', 'axe'), mind: { value: 'own-life', goal: goalOf('kill', 0) } };
    expect(modifiersIn(answered(vengeful, 'attacked', 'pot-lid'))).toEqual(['bad-deed']);
  });

  it('is fought off if the other backs down', () => {
    const doubted = answered(STUBBORN, 'called-bluff');
    expect(modifiersIn(doubted)).toEqual([]);
    expect(modifiersIn(accept(step(doubted, { type: 'back-down' })))).toContain('violence-fought-off');
  });
});

describe('violence that they see', () => {
  const seen = (setUp: (draft: DraftState) => void = () => {}) => {
    const draft = three();
    setUp(draft);
    undergo(draft, 1, 'watched-attack', 2, { to: 0, how: 'saw' });
    return draft;
  };

  it('makes those with a companion near readier to attack', () => {
    const draft = seen((start) => unite(start, [1, 3]));
    expect(modifiersIn(draft)).toEqual(['violence-seen-together']);
    expect(change(mindIn(draft), 'aggression')).toBeGreaterThan(0);
  });

  it('makes those who are alone less ready to', () => {
    const draft = seen();
    expect(modifiersIn(draft)).toEqual(['violence-seen-alone']);
    expect(change(mindIn(draft), 'aggression')).toBeLessThan(0);
  });

  it.each<[string, Partial<Contestant>]>([
    ['asleep', ASLEEP],
    ['out of sight', { position: { x: 5, y: 5 } }],
  ])('leaves them alone if their companion is %s', (_, mate) => {
    const draft = seen((start) => {
      unite(start, [1, 3]);
      start.contestants[3] = { ...(start.contestants[3] as Contestant), ...mate };
    });
    expect(modifiersIn(draft)).toEqual(['violence-seen-alone']);
  });
});

describe('a loss', () => {
  const loseTo = (who: ContestantId | null) => {
    const draft = three();
    undergo(draft, 1, who === null ? 'found-companion-killed' : 'killed-companion', who, { to: 3, how: 'saw' });
    return draft;
  };

  it('makes those who know who did it harder', () => {
    const draft = loseTo(2);
    expect(modifiersIn(draft)).toEqual(['loss-blamed']);
    expect(change(mindIn(draft), 'aggression')).toBeGreaterThan(0);
    expect(change(mindIn(draft), 'determinism')).toBeGreaterThan(0);
    expect(change(mindIn(draft), 'empathy')).toBeLessThan(0);
  });

  it('makes those who do not know softer, even if they suspect someone', () => {
    const draft = loseTo(null);
    undergo(draft, 1, 'suspected', 2, { to: 3 });
    expect(modifiersIn(draft)).toEqual(['loss-grieved']);
    expect(change(mindIn(draft), 'aggression')).toBeLessThan(0);
    expect(change(mindIn(draft), 'determinism')).toBeLessThan(0);
    expect(change(mindIn(draft), 'empathy')).toBeGreaterThan(0);
  });

  it('turns from grief to blame once they hear who did it, and counts once', () => {
    const draft = loseTo(null);
    undergo(draft, 1, 'killed-companion', 2, { to: 3, how: 'told' });
    expect(modifiersIn(draft)).toEqual(['loss-blamed']);
  });

  it('turns from blame to grief with food from someone', () => {
    const draft = loseTo(2);
    const [before] = mindIn(draft).modifiers;
    undergo(draft, 1, 'shared-food', 0);
    expect(modifiersIn(draft)).toEqual(['loss-grieved', 'kindness']);
    expect(mindIn(draft).modifiers[0]?.percent).toBe(before?.percent);
    expect(draft.history).toContainEqual(expect.objectContaining({ who: 1, type: 'lost-modifier', modifier: 'loss-blamed' }));
  });

  it('is not comforted by whoever did it', () => {
    const draft = loseTo(2);
    undergo(draft, 1, 'shared-food', 2);
    expect(modifiersIn(draft)).toEqual(['loss-blamed', 'kindness']);
  });

  it('adds to the same grief when a second loss is comforted', () => {
    const draft = loseTo(2);
    undergo(draft, 1, 'talked-with', 0);
    undergo(draft, 1, 'killed-companion', 2, { to: 4, how: 'saw' });
    undergo(draft, 1, 'talked-with', 0);
    expect(modifiersIn(draft)).toEqual(['loss-grieved']);
    expect(mindIn(draft).modifiers[0]?.percent).toBeLessThanOrEqual(100);
  });

  it('is comforted by a talk that ends well', () => {
    const start = talking([person(1), person(2), person(3)], {}, (draft) => {
      undergo(draft, 1, 'killed-companion', 2, { to: 3, how: 'saw' });
      const talk = draft.encounter?.talk;
      if (draft.encounter && talk) draft.encounter = { ...draft.encounter, talk: { ...talk, said: ['show-hands'] } };
    });
    expect(modifiersIn(start)).toEqual(['loss-blamed']);
    expect(modifiersIn(accept(step(start, { type: 'walk-away' } satisfies EncounterAction)))).toEqual(['loss-grieved']);
  });
});

describe('their own deeds', () => {
  const causesIn = (state: GameState, id: ContestantId) =>
    mindIn(state, id).modifiers.map(({ kind, cause }) => `${kind} ${cause.type === 'experience' ? cause.kind : ''}`);

  it('weigh on whoever killed someone', () => {
    const draft = three();
    kill(draft, 1, 'killed', { by: 2, weapon: null });
    expect(causesIn(draft, 2)).toEqual(['bad-deed killed-someone']);
  });

  it('weigh on whoever took the food of a sleeper', () => {
    const draft = three(carrying('bread'));
    takeFood(draft, 2, 1);
    expect(causesIn(draft, 2)).toEqual(['bad-deed stole-from']);
  });

  it('do good to whoever shared their food', () => {
    const giver = person(2, { ...carrying('bread', 'bread', 'bread'), traits: { empathy: 100, temptation: 0 } });
    const starving = person(1, { nourishedUntil: 0 });
    const draft = scene([starving, giver]);
    helpOut(draft, 2, 1);
    expect(causesIn(draft, 2)).toEqual(['good-deed shared-with']);
  });

  it('do good to whoever agreed to let the other live', () => {
    const draft = three();
    concludeFight(draft, startFight(draft, 2, 1, false), { end: 'truce', by: 1 });
    expect(causesIn(draft, 2)).toContain('good-deed spared-someone');
    expect(causesIn(draft, 1)).not.toContain('good-deed spared-someone');
  });
});
