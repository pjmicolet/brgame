import { describe, expect, it } from 'vitest';
import {
  actionCost,
  CONFIG,
  createContestant,
  createGame,
  isAlive,
  isWalkable,
  quadrantAt,
  simulateGame,
  step,
  takeTurn,
  terrainAt,
  visibleScene,
  visibleSites,
  type Action,
  type Contestant,
  type Direction,
  type GameEvent,
  type GameState,
  type Position,
  type Temperament,
  type Tie,
} from '../../src/sim/index.ts';
import { updateContacts } from '../../src/sim/contacts.ts';
import { setUpGame } from '../../src/sim/game.ts';
import { createMind, decide, viewOf } from '../../src/sim/npc.ts';
import { createRng } from '../../src/sim/rng.ts';
import { playNpcs } from '../../src/sim/step.ts';
import { accept, deepFreeze, playerOf, roundTrip, soloGame, WELL_FED } from './helpers.ts';

const HOUR = 3600;
const DAY = 24 * HOUR;
const REST: Action = { type: 'rest' };
const gap = (a: Position, b: Position) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
const game = deepFreeze(createGame(42));

/** The player only rests, and is kept alive, while the others get on with it. */
function wait(start: GameState, hours: number, onStep: (state: GameState) => GameState): GameState {
  const until = start.time + hours * HOUR;
  let state = start;
  while (state.outcome === null && state.time < until) {
    const contestants = state.contestants.map((c) =>
      c.id === 0 ? { ...c, ...WELL_FED, fatigue: 0, collar: 'disarmed' as const } : c,
    );
    state = onStep(accept(step({ ...state, contestants }, REST)));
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

const mindOf = (temperament: Temperament) => ({
  ...createMind(createRng(1, 0)),
  temperament,
  lingerUntil: 0,
  hasScattered: true,
});

describe('createGame', () => {
  it('starts when the player is sent out, with those before them already on the move', () => {
    for (let seed = 0; seed < 10; seed++) {
      const state = createGame(seed);
      expect(state.contestants).toHaveLength(50);
      expect(state.time).toBe(playerOf(state).departsAt);
      expect(step(state, REST).ok).toBe(true);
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

  it('only ever takes legal actions over whole runs', { timeout: 60_000 }, () => {
    // An illegal choice throws.
    for (let seed = 100; seed < 110; seed++) {
      const end = simulateGame(seed);
      expect(end.outcome).not.toBeNull();
      expect(end.contestants.every((c) => isAlive(c) === (c.death === null))).toBe(true);
      expect(end.contestants.every((c) => isWalkable(terrainAt(end.map, c.position)))).toBe(true);
    }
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
    expect([game.outlivesPlayer, simulateGame(1).outlivesPlayer]).toEqual([false, true]);
  });
});

describe('what an NPC knows', () => {
  it('is limited to known sites and people nearby', () => {
    const state = accept(step(game, { type: 'sleep', hours: 10 }));
    for (const { id, position } of state.contestants) {
      const view = viewOf(state, id);
      expect(Object.keys(view).sort()).toEqual(['map', 'me', 'nearby', 'scene', 'sites', 'time', 'zones']);
      expect(view.sites).toEqual(visibleSites(state, id));
      expect(view.scene).toEqual(visibleScene(state, id));
      for (const other of view.nearby) {
        expect(gap(other.position, position)).toBeLessThanOrEqual(CONFIG.contact.distance);
        expect(Object.keys(other).sort()).toEqual(['activity', 'id', 'position']);
      }
    }
  });

  it('is not changed by deciding', () => {
    const view = deepFreeze(viewOf(game, 7));
    const mind = deepFreeze(createMind(createRng(3, 0)));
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

  it('never steps into an active zone', () => {
    const mind = { ...mindOf('bold'), route: 'eeeeee' };
    const state = alone({ position: { x: 63, y: 60 }, mind });
    const east: Action = { type: 'move', direction: 'east' };
    expect(choose(state)).toEqual(east);
    const active = [quadrantAt({ x: 64, y: 60 })];
    expect(choose({ ...state, zones: { active, announced: [] } })).not.toEqual(east);
  });

  it('keeps friends together for days, and rivals apart', { timeout: 30_000 }, () => {
    const shareTogether = (kind: Tie['kind']) => {
      const start = meadow([
        { position: { x: 5, y: 5 } },
        { position: at, mind: mindOf('bold'), ties: [{ kind, with: 2 }] },
        { position: { x: 57, y: 56 }, mind: mindOf('restless'), ties: [{ kind, with: 1 }] },
      ]);
      let together = 0;
      let steps = 0;
      wait(start, 48, (state) => {
        const [, a, b] = state.contestants as [Contestant, Contestant, Contestant];
        steps++;
        if (gap(a.position, b.position) <= CONFIG.contact.endDistance) together++;
        return state;
      });
      return together / steps;
    };
    expect(shareTogether('friend')).toBeGreaterThan(0.6);
    expect(shareTogether('rival')).toBeLessThan(0.3);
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

  it('start within range, with who, where and when, and tell the player', () => {
    expect(walk(distance + 2, ['west']).state.contacts).toEqual([]);
    const { start, state, events } = walk(distance + 2, ['west', 'west']);
    const position = { x: home.x + distance, y: home.y };
    const time = start.time + 2 * actionCost(playerOf(start), { type: 'move', direction: 'west' });
    expect(state.contacts).toEqual([{ between: [0, 1], position, time }]);
    expect(state.meetings).toEqual([[0, 1]]);
    expect(events).toEqual([{ type: 'contact', contestantId: 0, otherId: 1, position }]);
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
      const state = meadow([{ position: home, ...change }, { position: home }]);
      const draft = { ...state, sites: [], contacts: [], contestants: [...state.contestants] };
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
});
