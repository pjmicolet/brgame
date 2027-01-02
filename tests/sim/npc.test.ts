import { describe, expect, it } from 'vitest';
import {
  actionCost,
  CONFIG,
  createContestant,
  createGame,
  encounterChoices,
  quadrantAt,
  step,
  takeTurn,
  terrainAt,
  visibleScene,
  visibleSites,
  type Action,
  type Contestant,
  type Direction,
  type DraftState,
  type GameEvent,
  type GameState,
  type Position,
  type Temperament,
  type Tie,
  type Traits,
} from '../../src/sim/index.ts';
import { createCharacters, type Character } from '../../src/sim/character.ts';
import { ORDINARY } from './people.ts';
import { nearbyContestants, updateContacts } from '../../src/sim/contacts.ts';
import { setUpGame } from '../../src/sim/game.ts';
import { createMind, decide, viewOf } from '../../src/sim/npc.ts';
import { createRng } from '../../src/sim/rng.ts';
import { goalOf } from '../../src/sim/staging/basics.ts';
import { playNpcs } from '../../src/sim/step.ts';
import { NO_PAST, accept, deepFreeze, playerOf, roundTrip, soloGame, FOOD, WELL_FED } from './helpers.ts';

const HOUR = 3600;
const DAY = 24 * HOUR;
const REST: Action = { type: 'rest' };
const LEAVING: ReadonlySet<Action['type']> = new Set(['slip-away', 'walk-away', 'flee']);
const gap = (a: Position, b: Position) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
const game = deepFreeze(createGame(42));

/** The player only rests, gets away from whoever turns up and is kept alive, while the others get on with it. */
function wait(start: GameState, hours: number, onStep: (state: GameState) => GameState): GameState {
  const until = start.time + hours * HOUR;
  let state = start;
  while (state.outcome === null && state.time < until) {
    const contestants = state.contestants.map((c) =>
      c.id === 0 ? { ...c, ...WELL_FED, fatigue: 0, collar: 'disarmed' as const } : c,
    );
    const away = state.encounter && encounterChoices(state).find(({ type }) => LEAVING.has(type));
    state = onStep(accept(step({ ...state, contestants }, away ?? REST)));
  }
  return state;
}

/** An all-field island with only the given contestants, who left the base long ago. */
function meadow(people: (Partial<Contestant> & { position: Position })[], time = 6 * HOUR): GameState {
  const solo = soloGame(1);
  return deepFreeze({
    ...solo,
    time,
    map: { ...solo.map, rows: solo.map.rows.map((row) => ','.repeat(row.length)) },
    sites: [],
    zones: { active: [], announced: [] },
    contestants: people.map((c, id) => ({ ...createContestant(id, c.position), ...WELL_FED, ...c })),
  });
}

/** A copy that the sim's own functions can change. */
const draftOf = (state: GameState): DraftState => ({
  ...state,
  rng: { ...state.rng },
  sites: [...state.sites],
  contestants: [...state.contestants],
  traces: {},
  contacts: [],
  fights: [],
  meetings: [],
  history: [],
});

const TRAITS_OF: Record<Temperament, Traits> = {
  cautious: { ...ORDINARY, determinism: 90 },
  bold: { ...ORDINARY, aggression: 80 },
  restless: { ...ORDINARY, determinism: 10 },
};
/** One that changes nothing about where they go, with no base on the map. */
const NO_GOAL = goalOf('leave', null, 'answers');

const mindOf = (temperament: Temperament) => ({
  ...createMind({ base: 'ordinary', modifiers: [], traits: TRAITS_OF[temperament], value: 'fairness', goal: NO_GOAL, feelings: [] }, NO_PAST, 0),
  lingerUntil: 0,
  hasScattered: true,
});

describe('createGame', () => {
  it('starts when the player is sent out, with those before them already on the move', () => {
    for (let seed = 0; seed < 10; seed++) {
      const state = createGame(seed);
      expect(state.contestants).toHaveLength(50);
      expect(state.time).toBe(playerOf(state).departsAt);
      // Now and then someone attacks the player right at the start, who has to deal with that first.
      expect(step(state, REST).ok).toBe(state.encounter === null);
    }
  });
});

describe('playing the NPCs', () => {
  it('returns control to the player at the end of their action', () => {
    const state = accept(step(game, { type: 'sleep', hours: 8 }));
    expect(state.time).toBe(game.time + 8 * HOUR);
    const { position } = playerOf(game);
    expect(state.contestants.some((other) => gap(other.position, position) > 20)).toBe(true);
  });

  it('tells the player only about themselves', () => {
    const events: GameEvent[] = [];
    let state: GameState = game;
    for (let i = 0; i < 12; i++) {
      const result = step(state, REST);
      if (result.ok) events.push(...result.events);
      state = accept(result);
    }
    expect(events.length).toBeGreaterThan(11);
    expect(events.every((e) => !('contestantId' in e) || e.contestantId === 0)).toBe(true);
  });

  it('is the same again, and after a JSON round trip at every step', { timeout: 60_000 }, () => {
    const end = wait(game, 3 * 24, deepFreeze);
    expect(wait(roundTrip(game), 3 * 24, roundTrip)).toStrictEqual(end);
    expect(end.contacts.length).toBeGreaterThan(0);
  });

  it('carries on after the player dies only if told to', { timeout: 30_000 }, () => {
    const start = setUpGame(1);
    const contestants = start.contestants.map((c) =>
      c.id === 0 ? { ...c, health: 1, nourishedUntil: 0, mind: mindOf('bold') } : c,
    );
    const end = (outlivesPlayer: boolean) =>
      playNpcs({ ...start, contestants, outlivesPlayer }).state;

    expect(end(false)).toMatchObject({ time: HOUR, outcome: 'died' });
    const whole = end(true);
    expect(playerOf(whole).death).toEqual({ cause: 'hunger', time: HOUR });
    expect(whole).toMatchObject({ time: 7 * DAY, outcome: 'died' });
    expect(game.outlivesPlayer).toBe(false);
  });
});

describe('what an NPC knows', () => {
  it('is limited to known sites and people nearby', () => {
    const state = accept(step(game, { type: 'sleep', hours: 10 }));
    for (const { id, position } of state.contestants) {
      const view = viewOf(state, id);
      expect(Object.keys(view).sort()).toEqual(['companions', 'isHelped', 'leader', 'map', 'me', 'nearby', 'scene', 'sites', 'time', 'warnAt', 'wayBack', 'wayToLeader', 'wayToNoise', 'zones']);
      expect(view.sites).toEqual(visibleSites(state, id));
      expect(view.scene).toEqual(visibleScene(state, id));
      // Only those whom someone has asked about the player have anything to warn them of.
      expect(view.warnAt).toBeNull();
      for (const other of view.nearby) {
        expect(gap(other.position, position)).toBeLessThanOrEqual(CONFIG.contact.distance);
        expect(Object.keys(other).sort()).toEqual(['activity', 'id', 'isDangerous', 'position']);
      }
    }
  });

  it('is not changed by deciding', () => {
    const view = deepFreeze(viewOf(game, 7));
    const mind = deepFreeze(createMind(createCharacters(createRng(3, 0), [{ ties: [] }])[0] as Character, NO_PAST, 0));
    const first = decide(view, mind, createRng(1, 0));
    expect(decide(view, mind, createRng(1, 0))).toEqual(first);
  });
});

describe('behaviour', () => {
  const at = { x: 56, y: 56 };
  const alone = (changes: Partial<Contestant>, time?: number) =>
    meadow([{ position: at, mind: mindOf('bold'), ...changes }], time);
  const choose = (state: GameState) =>
    decide(viewOf(state, 0), playerOf(state).mind ?? mindOf('bold'), createRng(1, 0)).action;

  it('eats when getting hungry, if there is food', () => {
    const bread = { kind: 'food', type: 'bread', owner: null } as const;
    const hungry = { nourishedUntil: 9 * HOUR };
    expect(choose(alone({ ...hungry, items: [bread] }))).toEqual({ type: 'eat' });
    expect(choose(alone(hungry)).type).not.toBe('eat');
    expect(choose(alone({ items: [bread] })).type).not.toBe('eat');
  });

  it('sleeps at night after a long day, and by day only when it has to', () => {
    const tired = { fatigue: 17 * HOUR };
    expect(choose(alone(tired, 17 * HOUR)).type).toBe('sleep');
    expect(choose(alone(tired, 6 * HOUR)).type).not.toBe('sleep');
    expect(choose(alone({ fatigue: 25 * HOUR }, 6 * HOUR)).type).toBe('sleep');
  });

  it('gets out of a closing area at the time its temperament says', () => {
    for (const temperament of ['cautious', 'bold', 'restless'] as const) {
      const { leaveHours } = CONFIG.npc.temperaments[temperament];
      // The player rests far away while contestant 1 decides.
      const start = {
        ...meadow(
          [{ position: { x: 5, y: 5 } }, { position: at, mind: mindOf(temperament) }],
          DAY - leaveHours * HOUR,
        ),
        zones: { active: [], announced: [quadrantAt(at)] },
      };
      const end = wait(start, leaveHours, (state) => state);
      expect(end.time).toBeGreaterThanOrEqual(DAY);
      expect(end.contestants[1]?.death, temperament).toBeNull();
      expect(quadrantAt(end.contestants[1]?.position as Position)).not.toEqual(quadrantAt(at));
    }
  });

  it('looks around only once before spending an hour', () => {
    const food = Array.from({ length: 5 }, () => FOOD);
    const start = meadow([{ position: { x: 40, y: 40 } }, { position: { x: 20, y: 20 }, items: food, mind: mindOf('cautious') }]);
    let looks = 0;
    for (let seed = 0; seed < 50; seed++) {
      const first = decide(viewOf(start, 1), mindOf('cautious'), createRng(seed, 0));
      if (first.action.type !== 'scan') continue;
      looks++;
      expect(decide(viewOf(start, 1), first.mind, createRng(seed, 1)).action).toEqual(REST);
    }
    expect(looks).toBeGreaterThan(0);
  });

  it('never steps into an active zone', () => {
    const mind = { ...mindOf('bold'), route: 'eeeeee' };
    const state = alone({ position: { x: 63, y: 60 }, mind });
    const east: Action = { type: 'move', direction: 'east' };
    expect(choose(state)).toEqual(east);
    const active = [quadrantAt({ x: 64, y: 60 })];
    expect(choose({ ...state, zones: { active, announced: [] } })).not.toEqual(east);
  });

  it('keeps a group together for days, and those who dislike each other apart', { timeout: 30_000 }, () => {
    const shareTogether = (affection: number, tie: Tie['kind'], isGroup: boolean) => {
      const mind = (temperament: Temperament, toward: number) => ({
        ...mindOf(temperament),
        feelings: [{ toward, affection, trust: affection, fear: 0 }],
      });
      const start = meadow([
        { position: { x: 5, y: 5 } },
        { position: at, mind: mind('bold', 2), ties: [{ kind: tie, with: 2 }] },
        { position: { x: 57, y: 56 }, mind: mind('restless', 1), ties: [{ kind: tie, with: 1 }] },
      ]);
      const groups = isGroup ? [{ members: [1, 2], leader: 1 }] : [];
      let together = 0;
      let steps = 0;
      wait({ ...start, groups }, 48, (state) => {
        const [, a, b] = state.contestants as [Contestant, Contestant, Contestant];
        steps++;
        if (gap(a.position, b.position) <= CONFIG.social.sight) together++;
        return state;
      });
      return together / steps;
    };
    expect(shareTogether(80, 'friend', true)).toBeGreaterThan(0.8);
    expect(shareTogether(-80, 'rival', false)).toBeLessThan(0.4);
  });
});

describe('contacts', () => {
  const { distance, endDistance } = CONFIG.contact;
  const home = { x: 40, y: 40 };

  /** The player sleeps at `home` while contestant 1, to the east, walks. */
  function walk(apart: number, directions: Direction[]) {
    const start = meadow([{ position: home }, { position: { x: home.x + apart, y: home.y } }]);
    let state = accept(takeTurn(start, 0, { type: 'sleep', hours: 10 }));
    const events: GameEvent[] = [];
    for (const direction of directions) {
      const result = takeTurn(state, 1, { type: 'move', direction });
      state = accept(result);
      if (result.ok) events.push(...result.events.filter(({ type }) => type === 'contact'));
    }
    return { start, state, events };
  }
  const times = (count: number, direction: Direction) => new Array<Direction>(count).fill(direction);

  it('are recorded within range, with who, where and when', () => {
    expect(walk(distance + 2, ['west']).state.contacts).toEqual([]);
    const { start, state } = walk(distance + 2, ['west', 'west']);
    const position = { x: home.x + distance, y: home.y };
    const time = start.time + 2 * actionCost(playerOf(start), { type: 'move', direction: 'west' });
    expect(state.contacts).toMatchObject([{ between: [0, 1], position, time }]);
    expect(state.meetings).toMatchObject([{ between: [0, 1], hasLooked: true }]);
  });

  it('count once until the two have moved well apart', () => {
    const contactsAfter = (steps: number) =>
      walk(distance + 1, [...times(1, 'west'), ...times(steps, 'east'), ...times(steps, 'west')])
        .state.contacts.length;
    expect(contactsAfter(endDistance - distance)).toBe(1);
    expect(contactsAfter(endDistance - distance + 1)).toBe(2);
  });

  it('do not happen with the dead or with those still inside the base', () => {
    const contactsWith = (change: Partial<Contestant>) => {
      const draft = draftOf(meadow([{ position: home, ...change }, { position: home }]));
      updateContacts(draft, 1);
      return draft.contacts.length;
    };
    expect(contactsWith({})).toBe(1);
    expect(contactsWith({ health: 0 })).toBe(0);
    expect(contactsWith({ departsAt: DAY })).toBe(0);
  });

  it('end when one of the two dies', () => {
    const { state } = walk(distance + 1, ['west']);
    const [player, other] = state.contestants as [Contestant, Contestant];
    const starving = { ...other, health: 1, nourishedUntil: state.time - HOUR + 60 };
    const after = accept(takeTurn({ ...state, contestants: [player, starving] }, 1, REST));
    expect(after.contestants[1]?.death?.cause).toBe('hunger');
    expect(after.meetings).toEqual([]);
  });

  /** Each side's share of noticing the other over many approaches, in percent. */
  function noticing(
    [me, other]: [Partial<Contestant>, Partial<Contestant>],
    changes: Partial<GameState> = {},
    isLeavingBase = false,
  ): [number, number] {
    const start = { ...meadow([{ position: home, ...me }, { position: home, ...other }]), ...changes };
    const seen: [number, number] = [0, 0];
    const tries = 4000;
    const draft = draftOf(start);
    for (let i = 0; i < tries; i++) {
      draft.meetings = [];
      draft.contacts = [];
      updateContacts(draft, 0, isLeavingBase);
      for (const id of draft.contacts[0]?.noticedBy ?? []) seen[id as 0 | 1]++;
    }
    return [(100 * seen[0]) / tries, (100 * seen[1]) / tries];
  }
  const doing = (action: Action): Partial<Contestant> => ({
    activity: { action, startedAt: 0, endsAt: DAY },
  });
  const { noticePercent, conspicuousPercent, openPercent } = CONFIG.contact;
  const near = (actual: number, expected: number) => expect(Math.abs(actual - expected)).toBeLessThan(2.5);

  it('give each side its own chance of noticing, by what the other is doing', () => {
    const [seesResting, seesWalking] = noticing([{}, {}]);
    near(seesWalking, noticePercent);
    near(seesResting, (noticePercent * conspicuousPercent.resting) / 100);
    const [seesSearching] = noticing([{}, doing({ type: 'inspect', thing: 0 })]);
    near(seesSearching, (noticePercent * conspicuousPercent.searching) / 100);
    const [, atTheDoor] = noticing([{}, {}], {}, true);
    near(atTheDoor, (noticePercent * conspicuousPercent.leavingBase) / 100);
    expect(seesWalking).toBeGreaterThan(seesSearching);
    expect(seesSearching).toBeGreaterThan(seesResting);
  });

  it('depend on perception and terrain, and a sleeper notices nothing', () => {
    const [, sleeper] = noticing([{}, doing({ type: 'sleep', hours: 8 })]);
    expect(sleeper).toBe(0);
    const [, atNight] = noticing([{}, {}], { time: 16 * HOUR });
    near(atNight, noticePercent * 0.6);
    const [, skilled] = noticing([{}, { stats: { conversation: 5, fighting: 5, survival: 10 } }]);
    near(skilled, Math.min(CONFIG.contact.mostPercent, noticePercent * 1.5));
    const forest = { ...game.map, rows: game.map.rows.map((row) => 'T'.repeat(row.length)) };
    if (terrainAt(forest, home) !== 'forest') throw new Error('Not a forest');
    const [, inForest] = noticing([{}, {}], { map: forest });
    near(inForest, (noticePercent * openPercent.forest) / 100);
  });

  it('are made only with someone who noticed, and the player is not told of the others', () => {
    const start = meadow([{ position: home }, { position: home }]);
    const outcomes = new Set<string>();
    for (let i = 0; i < 400; i++) {
      const draft = draftOf({ ...start, rng: { a: i, b: i * 7919, c: 5, d: 1 } });
      const events = updateContacts(draft, 1);
      const noticedBy = draft.contacts[0]?.noticedBy ?? [];
      outcomes.add(noticedBy.join());
      for (const id of [0, 1]) {
        const nearby = nearbyContestants(draft, id).map((c) => c.id);
        expect(nearby).toEqual(noticedBy.includes(id) ? [1 - id] : []);
      }
      const told = { type: 'contact', contestantId: 0, otherId: 1, position: home };
      expect(events).toEqual(noticedBy.includes(0) ? [told] : []);
      // Nothing changes until they have been well apart.
      updateContacts(draft, 0);
      expect(draft.contacts).toHaveLength(1);
    }
    expect([...outcomes].sort()).toEqual(['', '0', '0,1', '1']);
  });

  it('do not go through the walls of a building', () => {
    const lot = game.sites.find((site) => site.kind === 'lot');
    if (!lot) throw new Error('No lot');
    const place = `site:${lot.id}`;
    const inside = (room: number) => ({ position: lot.position, location: { place, room } });
    const outside = { position: lot.position, location: null };
    const { map, sites } = game;
    const meet = (a: Partial<Contestant>, b: Partial<Contestant>) => noticing([a, b], { map, sites })[1];
    expect(meet(inside(0), inside(1))).toBe(0);
    expect(meet(inside(0), outside)).toBe(0);
    const { mostPercent } = CONFIG.contact;
    near(meet(inside(1), inside(1)), Math.min(mostPercent, (noticePercent * openPercent.room) / 100));

    // Coming into the same room later is still the same approach.
    const start = meadow([{ ...inside(0) }, { ...inside(1) }]);
    const draft = draftOf({ ...start, map, sites });
    updateContacts(draft, 1);
    expect(draft.contacts).toMatchObject([{ noticedBy: [] }]);
    expect(draft.meetings).toMatchObject([{ hasLooked: false }]);
    draft.time += 60;
    draft.contestants[1] = { ...(draft.contestants[1] as Contestant), ...inside(0) };
    updateContacts(draft, 1);
    expect(draft.contacts).toMatchObject([{ time: draft.time }]);
    expect(draft.meetings).toMatchObject([{ hasLooked: true }]);
  });
});
