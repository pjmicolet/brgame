import { describe, expect, it } from 'vitest';
import {
  actionCost,
  CONFIG,
  createGame,
  parseReplay,
  playReplay,
  quadrantAt,
  recordAction,
  startReplay,
  step,
  walkView,
  type Action,
  type Contestant,
  type GameState,
  type HospitalRoomKind,
  type ItemType,
  type LootState,
  type MedicineType,
  type Site,
} from '../../src/sim/index.ts';
import { shareSpoils } from '../../src/sim/aftermath.ts';
import { setUpGame } from '../../src/sim/game.ts';
import { HOSPITAL_ROOMS } from '../../src/sim/hospital.ts';
import { signsFor } from '../../src/sim/large-loot.ts';
import { createItem } from '../../src/sim/items.ts';
import { decide, viewOf } from '../../src/sim/npc.ts';
import { describePlace, hoardsIn, placeOfSite } from '../../src/sim/places.ts';
import { createRng } from '../../src/sim/rng.ts';
import { playNpcs } from '../../src/sim/step.ts';
import { weighAttacking } from '../../src/sim/violence.ts';
import { accept, FOOD, patchContestant, perform, playerOf } from './helpers.ts';
import { busy, person, scene, type Changes } from './people.ts';

const BANDAGES = createItem('bandages');
const KIT = createItem('medicine-kit');
const { bandages, 'medicine-kit': kit } = CONFIG.medicine;
const use = (medicine: MedicineType): Action => ({ type: 'use-medicine', medicine });
const range = (count: number) => Array.from({ length: count }, (_, i) => i);
const count = (items: readonly { type: ItemType }[], type: ItemType) => items.filter((item) => item.type === type).length;

const GAMES = range(600).map((seed) => setUpGame(seed));
const hospitalOf = ({ sites }: GameState) => sites.find(({ kind }) => kind === 'hospital') as Site;
const placeIn = (game: GameState) => describePlace(game, placeOfSite(hospitalOf(game)));
const openedIn = (game: GameState) => game.traces[placeOfSite(hospitalOf(game))]?.opened ?? [];
const gamesWith = (loot: LootState) => GAMES.filter((game) => hospitalOf(game).loot === loot);

describe('medicine in the hospital', () => {
  it('is all there, partly gone or gone, each in about a third of the runs', () => {
    for (const loot of ['full', 'partly-emptied', 'stripped'] as const) {
      const share = gamesWith(loot).length / GAMES.length;
      expect(share, loot).toBeGreaterThan(0.27);
      expect(share, loot).toBeLessThan(0.4);
    }
  });

  it('is as much as its state says, and none at all once stripped', () => {
    for (const game of GAMES) {
      const { loot, items } = hospitalOf(game);
      for (const type of ['bandages', 'medicine-kit'] as const) {
        const { min, max } = CONFIG.hospital.stock[loot as LootState][type];
        expect(count(items, type)).toBeGreaterThanOrEqual(min);
        expect(count(items, type)).toBeLessThanOrEqual(max);
      }
      expect(items.length === 0).toBe(loot === 'stripped');
    }
  });

  it('lies in things of its own that nobody has opened, and so do the keys', () => {
    for (const game of GAMES) {
      const things = hoardsIn(game, placeIn(game)).map(({ thing }) => thing);
      expect(things).toHaveLength(hospitalOf(game).items.length + 1);
      expect(new Set(things).size).toBe(things.length);
      expect(things.filter((thing) => openedIn(game).includes(thing))).toEqual([]);
    }
  });

  it('includes kits in the pharmacy more than anywhere else', () => {
    const found = new Map<HospitalRoomKind, number>();
    for (const game of GAMES) {
      const { things } = placeIn(game);
      for (const { item, thing } of hoardsIn(game, placeIn(game))) {
        if (item.type !== 'medicine-kit') continue;
        const room = HOSPITAL_ROOMS[things[thing]?.room as number] as HospitalRoomKind;
        found.set(room, (found.get(room) ?? 0) + 1);
      }
    }
    const { pharmacy = 0, ...others } = Object.fromEntries(found);
    expect(pharmacy).toBeGreaterThan(Object.values(others).reduce((a, b) => a + b, 0));
  });

  it('leaves nothing opened when full, some things when partly emptied, and everything but what holds the keys when stripped', () => {
    for (const game of gamesWith('full')) expect(openedIn(game)).toEqual([]);
    for (const game of gamesWith('partly-emptied')) {
      expect(openedIn(game).length).toBeGreaterThan(0);
      expect(openedIn(game).length).toBeLessThan(placeIn(game).things.length);
    }
    for (const game of gamesWith('stripped')) expect(openedIn(game)).toHaveLength(placeIn(game).things.length - 1);
  });
});

describe('the signs in the hospital', () => {
  const inEntrance = (seed: number, scenario: 'hospital-full' | 'hospital-partly' | 'hospital-stripped') =>
    createGame(seed, { contestants: 1, scenario });

  it('tell its state in every room, from the entrance on', () => {
    const start = inEntrance(3, 'hospital-partly');
    expect(walkView(start)?.signs).toBe('partly-emptied');
    const { state } = perform(start, { type: 'go', room: HOSPITAL_ROOMS.indexOf('waiting-room') });
    expect(walkView(state)?.signs).toBe('partly-emptied');
  });

  it('match what is there on every island', () => {
    for (const game of GAMES) expect(signsFor(game, 0, placeIn(game))).toBe(hospitalOf(game).loot);
  });

  /** With so many of the items taken by someone, and the rest by nobody. */
  const takenBy = (game: GameState, by: number, count: number): GameState => {
    const taken = Array.from({ length: count }, (_, item) => ({ item, by }));
    return { ...game, traces: { [placeIn(game).id]: { opened: [], searched: [], taken, since: 0 } } };
  };

  it('follow what others took before', () => {
    const game = gamesWith('full')[0] as GameState;
    const all = hospitalOf(game).items.length;
    const signsAfter = (count: number) => signsFor(takenBy(game, 1, count), 0, placeIn(game));
    expect([1, all - 1, all].map(signsAfter)).toEqual(['partly-emptied', 'partly-emptied', 'stripped']);
  });

  it('do not show what the visitor took themselves', () => {
    const game = gamesWith('full')[0] as GameState;
    const state = takenBy(game, 0, hospitalOf(game).items.length);
    expect(signsFor(state, 0, placeIn(game))).toBe('full');
    expect(signsFor(state, 1, placeIn(game))).toBe('stripped');
  });

  it('stay the same during a visit, and are new on the next', () => {
    const start = inEntrance(3, 'hospital-full');
    const emptied = takenBy(start, 1, hospitalOf(start).items.length);
    const { state } = perform(emptied, { type: 'go', room: HOSPITAL_ROOMS.indexOf('waiting-room') });
    expect(walkView(state)?.signs).toBe('full');
    const outside = perform(perform(state, { type: 'go', room: 0 }).state, { type: 'leave' }).state;
    expect(walkView(perform(outside, { type: 'enter' }).state)?.signs).toBe('stripped');
  });

  it('are not known to those who only see it from outside', () => {
    const game = gamesWith('full')[0] as GameState;
    const { id, position } = hospitalOf(game);
    const state = patchContestant(game, 0, { position, discovered: [id] });
    expect(JSON.stringify(viewOf(state, 0))).not.toContain('"loot"');
  });
});

describe('bandages elsewhere', () => {
  it('are a few in lots outside the area of the base, and kits are nowhere', () => {
    for (const { sites, start } of GAMES.map((game) => ({ ...game, start: playerOf(game).position }))) {
      const others = sites.filter(({ kind }) => kind !== 'hospital');
      const holders = others.filter(({ items }) => count(items, 'bandages') > 0);
      expect(holders).toHaveLength(CONFIG.sites.bandages);
      expect(others.flatMap(({ items }) => items).filter(({ type }) => type === 'medicine-kit')).toEqual([]);
      for (const { kind, position, items } of holders) {
        expect(kind).toBe('lot');
        expect(items.length).toBeLessThanOrEqual(CONFIG.sites.lotItems.max);
        expect(quadrantAt(position)).not.toEqual(quadrantAt(start));
      }
    }
  });
});

describe('using medicine', () => {
  const hurt = (health: number, changes: Partial<Contestant> = {}) => scene([], { health, items: [BANDAGES, KIT], ...changes });
  const reasonFor = (state: GameState, action: Action) => {
    const result = step(state, action);
    return result.ok ? null : result.reason;
  };

  it.each([['bandages', bandages, KIT], ['medicine-kit', kit, BANDAGES]] as const)('heals with %s and uses them up', (type, { healing, minutes }, left) => {
    const start = hurt(50);
    const state = accept(step(start, use(type)));
    expect(playerOf(state).health).toBe(50 + healing);
    expect(playerOf(state).items).toEqual([left]);
    expect(state.time - start.time).toBe(actionCost(playerOf(start), use(type)));
    expect(actionCost({ ...playerOf(start), health: 100 }, use(type))).toBe(minutes * 60);
  });

  it('uses up one at a time', () => {
    const state = accept(step(hurt(50, { items: [BANDAGES, BANDAGES] }), use('bandages')));
    expect(playerOf(state).items).toEqual([BANDAGES]);
  });

  it('never heals beyond full health', () => {
    const start = hurt(99);
    const result = step(start, use('medicine-kit'));
    expect(playerOf(accept(result)).health).toBe(100);
    expect(result).toMatchObject({ events: expect.arrayContaining([expect.objectContaining({ type: 'used-medicine', healed: 1 })]) });
  });

  it('is rejected at full health, without the medicine, and for things that are no medicine', () => {
    expect(reasonFor(hurt(100), use('bandages'))).toBe('full-health');
    expect(reasonFor(hurt(50, { items: [BANDAGES] }), use('medicine-kit'))).toBe('no-medicine');
    for (const medicine of ['bread', 'toString', null]) {
      expect(reasonFor(hurt(50, { items: [FOOD] }), { type: 'use-medicine', medicine } as unknown as Action)).toBe('invalid-action');
    }
  });

  it('is rejected face to face with someone', () => {
    const draft = hurt(50);
    draft.contestants.push(person(1));
    draft.encounter = { other: 1, stage: 'face-off', isWatched: false, cameToTalk: false, asked: [], fight: null };
    expect(reasonFor(draft, use('bandages'))).toBe('in-encounter');
  });

  it('heals the starving, who stay hungry', () => {
    const start = hurt(50, { nourishedUntil: 0 });
    const state = accept(step(start, use('medicine-kit')));
    expect(playerOf(state).nourishedUntil).toBe(0);
    expect(playerOf(state).health).toBe(50 + kit.healing);
  });

  it('comes to nothing when somebody interrupts it, and keeps the medicine', () => {
    const attacker = { traits: { bold: 95, generous: 5 }, items: [createItem('bat')] };
    const start = hurt(50, { position: { x: 40, y: 40 } });
    const walker = person(1, { ...attacker, position: { x: 43, y: 40 }, mind: { route: 'www' } });
    for (const i of range(100)) {
      const result = step({ ...start, contestants: [...start.contestants, walker], rng: createRng(i, 1) }, use('medicine-kit'));
      if (!result.ok || !result.events.some(({ type }) => type === 'interrupted')) continue;
      expect(count(playerOf(result.state).items, 'medicine-kit')).toBe(1);
      expect(playerOf(result.state).health).toBeLessThanOrEqual(50);
      return;
    }
    throw new Error('Never interrupted');
  });

  it('is played back from a replay', () => {
    const options = { contestants: 4, scenario: 'medicine' } as const;
    const start = createGame(5, options);
    const state = accept(step(start, use('bandages')));
    const replay = recordAction(startReplay({ commit: 'abc1234', isDirty: false }, 5, options, start), use('bandages'), state);
    const parsed = parseReplay(JSON.stringify(replay));
    if (!parsed.ok) throw new Error(parsed.error);
    expect(playReplay(parsed.replay)).toMatchObject({ divergence: null, state });
  });
});

describe('NPCs with medicine', () => {
  const HURT: Changes = { health: 40, items: [BANDAGES, KIT] };
  const AWAY = { x: 5, y: 5 };
  const choose = (changes: Changes, others: Changes[] = [], groups: GameState['groups'] = []) => {
    const me = person(1, changes);
    const people = [me, ...others.map((one, i) => person(i + 2, one))];
    const meetings = others.map((_, i) => ({ between: [1, i + 2], aware: [1], hasLooked: true }) as const);
    const state = { ...scene(people, { position: AWAY }), groups, meetings };
    return decide(viewOf(state, 1), me.mind, createRng(1, 0)).action;
  };

  it('use what heals most without going to waste', () => {
    expect(choose({ ...HURT, health: 100 - kit.healing })).toEqual(use('medicine-kit'));
    expect(choose({ ...HURT, health: 100 - kit.healing + 1 })).toEqual(use('bandages'));
    expect(choose({ ...HURT, health: 100 - bandages.healing + 1 }).type).not.toBe('use-medicine');
  });

  it('wait until strangers are gone, but not for their companions', () => {
    expect(choose(HURT, [{}]).type).not.toBe('use-medicine');
    expect(choose(HURT, [{}], [{ members: [1, 2], leader: 2 }])).toEqual(use('medicine-kit'));
  });

  it('have it on record with a reason', () => {
    const draft = scene([person(1, { health: 40, items: [KIT] })], { position: AWAY, ...busy({ type: 'rest' }) });
    const { state } = playNpcs(draft);
    expect(state.history).toContainEqual(
      expect.objectContaining({ who: 1, type: 'used-medicine', item: 'medicine-kit', reasons: [{ type: 'need', need: 'healing' }] }),
    );
    expect(state.contestants[1]?.health).toBe(80);
  });

  it('do not count it as health when they think of attacking', () => {
    const weigh = (mine: Changes, theirs: Partial<Contestant>) => {
      const state = scene([person(1, mine)], theirs);
      return weighAttacking(state, state.contestants[1] as ReturnType<typeof person>, state.contestants[0] as Contestant);
    };
    const without = weigh({ health: 40, items: [] }, { health: 60, items: [] });
    expect(weigh(HURT, { health: 60, items: [KIT] })).toEqual(without);
  });

  it('take it as their share of the spoils only when hurt', () => {
    const takenAt = (health: number) => {
      const draft = scene([person(1, { health, items: [FOOD, FOOD] }), person(2, { health: 0, items: [KIT] })]);
      return shareSpoils(draft, { dead: [2], next: 1, hasTaken: false, companions: [], helpers: [1] });
    };
    expect(takenAt(50)).toEqual([{ by: 1, took: KIT }]);
    expect(takenAt(100)).toEqual([]);
  });
});
