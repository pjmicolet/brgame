import { describe, expect, it } from 'vitest';
import {
  ammunitionView,
  CONFIG,
  createGame,
  encounterChoices,
  parseReplay,
  playReplay,
  quadrantAt,
  recordAction,
  startReplay,
  step,
  type Action,
  type GameState,
  type Item,
} from '../../src/sim/index.ts';
import { shareSpoils } from '../../src/sim/aftermath.ts';
import { createAmmunition, loadGun, roundsIn } from '../../src/sim/ammunition.ts';
import { fire, strike } from '../../src/sim/blows.ts';
import { setUpGame, setUpSimulation } from '../../src/sim/game.ts';
import { asSeenBy } from '../../src/sim/gun-looks.ts';
import { generateIsland } from '../../src/sim/island.ts';
import { createItem } from '../../src/sim/items.ts';
import { undergo } from '../../src/sim/lives.ts';
import { decide, viewOf } from '../../src/sim/npc.ts';
import { describePlace, hoardsIn, placeOfSite } from '../../src/sim/places.ts';
import { createRng } from '../../src/sim/rng.ts';
import { playNpcs } from '../../src/sim/step.ts';
import { weaponChoices } from '../../src/sim/violence.ts';
import { accept, FOOD, patchContestant, playerOf, soloGame } from './helpers.ts';
import { person, scene, STILL, type Changes, type Npc } from './people.ts';

const { cache, lot, rounds } = CONFIG.sites.ammunition;
const { pistol: PISTOL_HOLDS, automatic: AUTOMATIC_HOLDS } = CONFIG.fighting.shots;
const range = (count: number) => Array.from({ length: count }, (_, i) => i);
const isAmmunition = ({ type }: Item) => type === 'ammunition';
const pistol = (shots: number): Item => ({ ...createItem('pistol'), shots });
const automatic = (shots: number): Item => ({ ...createItem('automatic'), shots });
const load = (gun: 'pistol' | 'automatic'): Action => ({ type: 'load-gun', gun });
const carrying = (...items: Item[]): GameState => patchContestant(soloGame(3), 0, { items });
const reasonFor = (state: GameState, action: Action) => {
  const result = step(state, action);
  return result.ok ? null : result.reason;
};

describe('ammunition on the island', () => {
  it('lies in a few caches and lots outside the area of the base, on every seed', { timeout: 60_000 }, () => {
    for (const seed of range(300)) {
      const { sites, start } = generateIsland(seed);
      const holders = sites.filter(({ items }) => items.some(isAmmunition));
      for (const [kind, { min, max }] of Object.entries({ cache, lot })) {
        const count = holders.filter((site) => site.kind === kind).length;
        expect(count, `seed ${seed}, ${kind}`).toBeGreaterThanOrEqual(min);
        expect(count, `seed ${seed}, ${kind}`).toBeLessThanOrEqual(max);
      }
      expect(holders.every(({ kind }) => kind === 'cache' || kind === 'lot')).toBe(true);
      for (const { position } of holders) expect(quadrantAt(position)).not.toEqual(quadrantAt(start));
    }
  });

  it('comes in small numbers of rounds, of every size', { timeout: 60_000 }, () => {
    const sizes = range(100).flatMap((seed) => generateIsland(seed).sites.flatMap(({ items }) => items.filter(isAmmunition).map((item) => item.rounds)));
    expect([...new Set(sizes)].sort()).toEqual(range(rounds.max - rounds.min + 1).map((i) => rounds.min + i));
  });

  it('is in nobody\'s bag at the start', () => {
    for (const seed of range(50)) expect(setUpGame(seed).contestants.some(({ items }) => items.some(isAmmunition))).toBe(false);
  });

  it('leaves everything else in a place where it was', () => {
    for (const seed of range(25)) {
      const game = { ...soloGame(seed), time: 0 };
      for (const site of game.sites.filter(({ items }) => items.some(isAmmunition))) {
        const without = { ...site, items: site.items.filter((item) => !isAmmunition(item)) };
        const before = { ...game, sites: game.sites.map((one) => (one === site ? without : one)) };
        const hoards = (state: GameState) => hoardsIn(state, describePlace(state, placeOfSite(site)));
        expect(hoards(game).filter(({ item }) => !isAmmunition(item))).toEqual(hoards(before));
      }
    }
  });
});

describe('loading a gun', () => {
  it('fills it up and leaves the other rounds', () => {
    const { items } = loadGun([pistol(2), createAmmunition(6)], 'pistol') ?? {};
    expect(items).toEqual([pistol(PISTOL_HOLDS), createAmmunition(6 - (PISTOL_HOLDS - 2))]);
  });

  it('uses the ammunition up when there is just enough', () => {
    expect(loadGun([pistol(PISTOL_HOLDS - 3), createAmmunition(3)], 'pistol')?.items).toEqual([pistol(PISTOL_HOLDS)]);
  });

  it('puts in what there is when that is not enough, from several items', () => {
    expect(loadGun([createAmmunition(3), automatic(1), createAmmunition(4)], 'automatic')).toEqual({ items: [automatic(8)], rounds: 7, shots: 8 });
  });

  it('takes the same rounds for either gun, and leaves the other gun as it is', () => {
    const items = [pistol(0), automatic(0), createAmmunition(5)];
    expect(loadGun(items, 'pistol')?.items).toEqual([pistol(5), automatic(0)]);
    expect(loadGun(items, 'automatic')?.items).toEqual([pistol(0), automatic(5)]);
  });

  it('passes over a full gun of the same kind', () => {
    expect(loadGun([pistol(PISTOL_HOLDS), pistol(0), createAmmunition(3)], 'pistol')?.items).toEqual([pistol(PISTOL_HOLDS), pistol(3)]);
  });

  it('takes the player a few minutes and tells them', () => {
    const start = carrying(pistol(0), createAmmunition(4));
    const result = step(start, load('pistol'));
    expect(result.ok && result.events).toContainEqual({ type: 'loaded-gun', contestantId: 0, gun: 'pistol', rounds: 4, shots: 4 });
    expect(accept(result).time - start.time).toBe((CONFIG.fighting.loadMinutes * CONFIG.time.ticksPerHour) / 60);
  });

  it('lets an empty gun be fired again', () => {
    const draft = scene([person(1, STILL)], { items: [pistol(0), createAmmunition(4)] });
    expect(fire(draft, 0, 'pistol', 1)).toBeNull();
    const loaded = scene([person(1, STILL)], { items: loadGun(playerOf(draft).items, 'pistol')?.items ?? [] });
    expect(fire(loaded, 0, 'pistol', 1)).toBe(3);
  });

  it.each([
    ['no-gun', [createItem('knife'), createAmmunition(3)], 'pistol'],
    ['no-gun', [automatic(0), createAmmunition(3)], 'pistol'],
    ['gun-full', [pistol(PISTOL_HOLDS), createAmmunition(3)], 'pistol'],
    ['no-ammunition', [pistol(0)], 'pistol'],
    ['invalid-action', [createItem('crossbow'), createAmmunition(3)], 'crossbow'],
    ['invalid-action', [pistol(0), createAmmunition(3)], null],
  ] as const)('is rejected for %s', (reason, items, gun) => {
    expect(reasonFor(carrying(...items), { type: 'load-gun', gun } as unknown as Action)).toBe(reason);
  });

  it('is not possible face to face or in a fight', () => {
    const items = [pistol(0), createAmmunition(3)];
    for (const scenario of ['threat-gun', 'fight-three-each'] as const) {
      const state = patchContestant(createGame(4, { scenario }), 0, { items });
      expect(reasonFor(state, load('pistol'))).toBe('in-encounter');
      expect(ammunitionView(state)).toEqual({ rounds: 3, loadable: [] });
    }
  });

  it('is played back from a replay', () => {
    const options = { contestants: 4, scenario: 'ammunition-found' } as const;
    let state = createGame(5, options);
    let replay = startReplay({ commit: 'abc1234', isDirty: false }, 5, options, state);
    const place = describePlace(state, playerOf(state).location?.place as string);
    const thing = hoardsIn(state, place).findLast(({ item }) => isAmmunition(item))?.thing as number;
    for (const action of [{ type: 'inspect', thing }, load('pistol')] as const) {
      state = accept(step(state, action));
      replay = recordAction(replay, action, state);
    }
    expect(playerOf(state).items.find(({ type }) => type === 'pistol')?.shots).toBe(PISTOL_HOLDS);
    const parsed = parseReplay(JSON.stringify(replay));
    if (!parsed.ok) throw new Error(parsed.error);
    expect(playReplay(parsed.replay)).toMatchObject({ divergence: null, state });
  });
});

describe('what the player is shown', () => {
  it('is their rounds, and each kind of gun that can be loaded', () => {
    const state = carrying(createItem('crossbow'), pistol(PISTOL_HOLDS), automatic(2), createAmmunition(3), createAmmunition(4));
    expect(ammunitionView(state)).toEqual({ rounds: 7, loadable: [{ gun: 'automatic', shots: 2, capacity: AUTOMATIC_HOLDS }] });
  });

  it('is no gun to load without rounds', () => {
    expect(ammunitionView(carrying(pistol(0)))).toEqual({ rounds: 0, loadable: [] });
  });
});

describe('ammunition in hand', () => {
  it('is no weapon to fight with', () => {
    expect(weaponChoices(person(1, { items: [createAmmunition(3)] }))).toEqual([null]);
  });

  it('cannot be eaten', () => {
    expect(reasonFor(carrying(createAmmunition(3)), { type: 'eat' })).toBe('no-food');
  });

  it('is left behind by the dead for the player to take', () => {
    const draft = scene([person(1, { health: 0, items: [createAmmunition(3)] })]);
    draft.encounter = { other: 1, stage: 'spoils', isWatched: false, cameToTalk: false, asked: [], fight: null };
    expect(encounterChoices(draft)).toContainEqual({ type: 'take', item: 0 });
    expect(roundsIn(playerOf(accept(step(draft, { type: 'take', item: 0 }))).items)).toBe(3);
  });
});

describe('NPCs', () => {
  const choose = (changes: Changes, isWithStranger = false) => {
    const me = person(1, changes);
    const people = isWithStranger ? [me, person(2)] : [me];
    const meetings = isWithStranger ? [{ between: [1, 2], aware: [1], hasLooked: true } as const] : [];
    const state = { ...scene(people, { position: { x: 5, y: 5 } }), meetings };
    return decide(viewOf(state, 1), me.mind, createRng(1, 0)).action;
  };

  it('load a gun that is not full', () => {
    expect(choose({ items: [pistol(PISTOL_HOLDS - 1), createAmmunition(3)] })).toEqual(load('pistol'));
    expect(choose({ items: [pistol(PISTOL_HOLDS), createAmmunition(3)] }).type).not.toBe('load-gun');
  });

  it('wait until strangers are gone', () => {
    expect(choose({ items: [pistol(0), createAmmunition(3)] }, true).type).not.toBe('load-gun');
  });

  it('take ammunition as their share of the spoils only when they have a gun', () => {
    const takenWith = (weapon: Item) => {
      const draft = scene([person(1, { items: [FOOD, FOOD, weapon] }), person(2, { health: 0, items: [createAmmunition(3)] })]);
      return shareSpoils(draft, { dead: [2], next: 1, hasTaken: false, companions: [], helpers: [1] });
    };
    expect(takenWith(pistol(0))).toEqual([{ by: 1, took: createAmmunition(3) }]);
    expect(takenWith(createItem('knife'))).toEqual([]);
  });

  it('find ammunition and load guns with it in whole runs', { timeout: 120_000 }, () => {
    const hasLoaded = range(10).some((seed) => {
      const { events } = playNpcs(setUpSimulation(seed));
      return events.some(({ type }) => type === 'loaded-gun');
    });
    expect(hasLoaded).toBe(true);
  });

  it('no longer take a gun to be empty once they see it fired', () => {
    const draft = scene([person(1, STILL)], { items: [pistol(3)] });
    undergo(draft, 1, 'saw-empty', 0);
    strike(draft, 0, 1, 'pistol', null);
    const emptied = { ...playerOf(draft), items: [pistol(0)] };
    expect(asSeenBy(draft.contestants[1] as Npc, emptied).items[0]?.shots).toBe(PISTOL_HOLDS);
  });
});
