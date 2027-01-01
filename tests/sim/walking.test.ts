import { describe, expect, it } from 'vitest';
import {
  createGame,
  encounterChoices,
  parseReplay,
  playReplay,
  recordAction,
  startReplay,
  step,
  walkView,
  type Action,
  type Contestant,
  type GameState,
  type GridStance,
  type HospitalRoomKind,
  type Site,
} from '../../src/sim/index.ts';
import { actionCost } from '../../src/sim/actions.ts';
import { flightOf } from '../../src/sim/getaway.ts';
import { HOSPITAL_ROOMS } from '../../src/sim/hospital.ts';
import { describePlace, placeOfSite } from '../../src/sim/places.ts';
import { createRng } from '../../src/sim/rng.ts';
import { playerInRoom } from '../../src/sim/walking.ts';
import { walkFor } from '../../src/sim/ways.ts';
import { accept, patchContestant, perform, playerOf, soloGame, unlocked, WELL_FED } from './helpers.ts';
import { person, type Changes } from './people.ts';

const HOUR = 3600;
const range = (count: number) => Array.from({ length: count }, (_, i) => i);
const numberOf = (kind: HospitalRoomKind) => HOSPITAL_ROOMS.indexOf(kind);
const go = (kind: HospitalRoomKind) => ({ type: 'go', room: numberOf(kind) }) as const;
const FORWARD: Action = { type: 'step', way: 'forward' };
const LEAVE = { type: 'leave' } as const;

const siteOf = (game: GameState) => game.sites.find(({ kind }) => kind === 'hospital') as Site;
const placeIn = (game: GameState) => describePlace(game, placeOfSite(siteOf(game)));
const ISLANDS = range(20).map(soloGame);
const [GAME] = ISLANDS as [GameState];

const MILD: Changes = { traits: { empathy: 60, aggression: 25, determinism: 35 }, items: [], ...WELL_FED };
type Other = Changes & { in: HospitalRoomKind };

/** The player just inside a room by day, with others who are awake and stay where they are. */
function inside(kind: HospitalRoomKind, others: Other[] = [], game = GAME, player: Partial<Contestant> = {}): GameState {
  const { position } = siteOf(game);
  const place = placeIn(game);
  const time = 2 * HOUR;
  const activity = { action: { type: 'rest' }, startedAt: time, endsAt: time + 9 * HOUR } as const;
  const people = others.map(({ in: room, ...changes }, i) =>
    person(i + 1, { ...MILD, position, activity, location: { place: place.id, room: numberOf(room) }, ...changes }),
  );
  return {
    ...game,
    time,
    zones: { active: [], announced: [] },
    contestants: [{ ...playerOf(game), ...WELL_FED, position, location: playerInRoom(game, place, numberOf(kind)), ...player }, ...people],
  };
}
const roll = (state: GameState, i: number): GameState => ({ ...state, rng: createRng(i, 60) });
const stanceOf = (state: GameState) => playerOf(state).location?.stance as GridStance;
const reasonOf = (state: GameState, action: unknown) => {
  const result = step(state, action as Action);
  return result.ok ? null : result.reason;
};

/** How often in a hundred something is true of the state that comes out. */
const shareOf = (start: GameState, play: (state: GameState) => GameState, test: (state: GameState) => boolean) =>
  range(100).filter((i) => test(play(roll(start, i)))).length;
const hasMet = ({ encounter }: GameState) => encounter !== null;
const through = (state: GameState, ...rooms: HospitalRoomKind[]) =>
  rooms.reduce((at, room) => (at.encounter ? at : perform(at, go(room)).state), state);

describe('a step', () => {
  it('takes ten seconds, and longer for the hurt and tired', () => {
    const fit = inside('ward');
    const hurt = inside('ward', [], GAME, { health: 20 });
    expect(accept(step(fit, FORWARD)).time - fit.time).toBe(10);
    expect(accept(step(hurt, FORWARD)).time - hurt.time).toBe(actionCost(playerOf(hurt), FORWARD));
    expect(actionCost(playerOf(hurt), FORWARD)).toBeGreaterThan(10);
  });

  it('goes any way without turning, except through an exit or down the stairs', () => {
    const start = inside('ward');
    const there = accept(step(start, FORWARD));
    const back = accept(step(there, { type: 'step', way: 'back' }));
    expect(stanceOf(back)).toEqual(stanceOf(start));
    const atExit = perform(inside('entrance-hall'), { type: 'turn', facing: 'south' }).state;
    expect(walkView(atExit)?.isFacingExit).toBe(true);
    const turnedAway = accept(step(atExit, { type: 'turn', facing: 'north' }));
    expect(reasonOf(turnedAway, { type: 'step', way: 'back' })).toBe('blocked');
    expect(playerOf(accept(step(atExit, FORWARD))).location).toBeNull();
  });

  it('is refused into walls and furniture, which costs nothing', () => {
    const start = inside('ward');
    const [thing] = placeIn(GAME).things.flatMap(({ room }, id) => (room === numberOf('ward') ? [id] : []));
    const facing = walkFor(start, { type: 'inspect', thing: thing as number }).slice(0, -1);
    const state = facing.reduce((at, action) => accept(step(at, action)), start);
    expect(step(state, FORWARD)).toEqual({ ok: false, state, reason: 'blocked' });
  });

  it('is only for the player in a large place', () => {
    expect(reasonOf(GAME, FORWARD)).toBe('not-in-location');
    expect(reasonOf(GAME, { type: 'turn', facing: 'north' })).toBe('not-in-location');
  });

  it('is refused if it makes no sense', () => {
    for (const way of ['up', 'constructor', undefined, 1]) expect(reasonOf(inside('ward'), { type: 'step', way })).toBe('invalid-action');
    for (const facing of ['up', 'constructor', undefined, 1]) expect(reasonOf(inside('ward'), { type: 'turn', facing })).toBe('invalid-action');
  });

  it('adds up to the same tiredness and hunger as the same time spent walking', () => {
    const start = inside('ward');
    let state = start;
    for (const i of range(180)) state = accept(step(state, { type: 'step', way: i % 2 ? 'back' : 'forward' }));
    expect(state.time - start.time).toBe(HOUR / 2);
    expect(playerOf(state).fatigue - playerOf(start).fatigue).toBe(HOUR / 2);
    expect(playerOf(state).nourishedUntil).toBe(playerOf(start).nourishedUntil);
  });
});

it('turning takes no time and draws nothing', () => {
  const start = inside('ward', [{ in: 'ward' }]);
  const state = accept(step(start, { type: 'turn', facing: 'south' }));
  expect(stanceOf(state).facing).toBe('south');
  expect({ time: state.time, rng: state.rng, encounter: state.encounter }).toEqual({ time: start.time, rng: start.rng, encounter: null });
});

describe('the whole hospital', () => {
  it('can be searched, thing by thing, from the entrance', () => {
    for (const game of ISLANDS) {
      const start = unlocked(inside('entrance-hall', [], game));
      placeIn(game).things.forEach(({ room }, thing) => {
        const { state } = perform(start, { type: 'inspect', thing });
        expect(playerOf(state).location?.room).toBe(room);
        expect(walkView(state)).toMatchObject({ facedThing: thing });
        expect(walkView(state)?.things.find(({ id }) => id === thing)?.isOpened).toBe(true);
      });
    }
  });

  it('can be left by every exit', () => {
    let backDoors = 0;
    for (const game of ISLANDS) {
      const exits = placeIn(game).building?.plan.links.filter(({ kind }) => kind === 'outside') ?? [];
      expect(walkView(inside('ward', [], game))?.exits).toEqual(exits);
      for (const { level, x, y, side } of exits) {
        const isBackDoor = y < 12;
        if (isBackDoor) backDoors++;
        const start = inside(isBackDoor ? 'back-corridor' : 'entrance-hall', [], game);
        const { state } = perform(start, LEAVE);
        const last = walkFor(start, LEAVE).slice(0, -1).reduce((at, action) => accept(step(at, action)), start);
        expect(stanceOf(last)).toEqual({ level, x, y, facing: side });
        expect(playerOf(state)).toMatchObject({ location: null, position: siteOf(game).position });
      }
    }
    expect(backDoors).toBeGreaterThan(0);
  });

  it('lets nothing be searched twice by the same person', () => {
    const start = inside('ward');
    const thing = placeIn(GAME).things.findIndex(({ room }) => room === numberOf('ward'));
    const { state } = perform(start, { type: 'inspect', thing });
    expect(walkView(state)).toMatchObject({ facedThing: thing });
    expect(walkView(state)?.things.filter(({ isSearched }) => isSearched).map(({ id }) => id)).toEqual([thing]);
    expect(reasonOf(state, { type: 'inspect', thing })).toBe('already-searched');

    const byAnother = { opened: [thing], searched: [{ thing, by: 1 }], taken: [], since: 0 };
    const other = { ...state, traces: { [placeIn(state).id]: byAnother } };
    expect(walkView(other)?.things.find(({ id }) => id === thing)).toMatchObject({ isOpened: true, isSearched: false });
    expect(reasonOf(other, { type: 'inspect', thing })).toBeNull();
  });

  it('lets only what is right in front be searched', () => {
    const start = inside('ward');
    placeIn(GAME).things.forEach((_, thing) => {
      if (walkView(start)?.facedThing !== thing) expect(reasonOf(start, { type: 'inspect', thing })).toBe('out-of-reach');
    });
  });
});

describe('what the player can see', () => {
  it('has nothing on people whom they have not noticed', () => {
    expect(walkView(inside('ward', [{ in: 'ward' }, { in: 'pharmacy' }]))).toEqual(walkView(inside('ward')));
  });

  it('has the things of their own room only', () => {
    const { things } = placeIn(GAME);
    const ids = walkView(inside('mortuary'))?.things.map(({ id }) => id);
    expect(ids).toEqual(things.flatMap(({ room }, id) => (room === numberOf('mortuary') ? [id] : [])));
  });

  it('has no tiles outdoors or in an ordinary building', () => {
    const house = GAME.sites.find(({ kind }) => kind !== 'hospital' && kind !== 'base') as Site;
    const outside = patchContestant(GAME, 0, { position: house.position, location: null });
    expect(walkView(outside)).toBeNull();
    const indoors = accept(step(outside, { type: 'enter' }));
    expect(playerOf(indoors).location).not.toBeNull();
    expect(walkView(indoors)).toBeNull();
  });
});

describe('meeting people on the way', () => {
  it('is likely all through a room with someone awake, and impossible when nobody is there', () => {
    const cross = (state: GameState) => through(state, 'back-corridor', 'stairs');
    expect(shareOf(inside('front-corridor', [{ in: 'back-corridor' }]), cross, hasMet)).toBeGreaterThan(75);
    expect(shareOf(inside('front-corridor', [{ in: 'mortuary' }]), cross, hasMet)).toBe(0);
  });

  it('does not happen on the threshold itself', () => {
    const start = inside('front-corridor', [{ in: 'ward' }]);
    expect(shareOf(start, (state) => through(state, 'ward'), hasMet)).toBe(0);
  });

  it('happens to those who stand still or search just as well', () => {
    const start = through(inside('front-corridor', [{ in: 'ward' }]), 'ward');
    const rest = (state: GameState) => accept(step(state, { type: 'rest' }));
    expect(shareOf(start, rest, hasMet)).toBeGreaterThan(90);
    const search = (state: GameState) => perform(state, { type: 'inspect', thing: walkView(state)?.things[0]?.id as number }).state;
    expect(shareOf(start, search, hasMet)).toBeGreaterThan(90);
  });

  it('does not happen again right after slipping away', () => {
    const start = through(inside('front-corridor', [{ in: 'ward' }]), 'ward');
    const slipped = range(400).flatMap((i) => {
      const met = accept(step(roll(start, i), { type: 'rest' }));
      if (!encounterChoices(met).some(({ type }) => type === 'slip-away')) return [];
      const state = accept(step(met, { type: 'slip-away' }));
      return state.encounter ? [] : [through(state, 'front-corridor')];
    });
    expect(slipped.length).toBeGreaterThan(5);
    expect(slipped.filter(hasMet)).toEqual([]);
  });
});

describe('being chased on foot', () => {
  /** Until the player is out, caught or rid of whoever was after them. */
  function run(seed: number, next: (state: GameState) => Action): 'out' | 'caught' | 'lost' {
    let state = createGame(seed, { contestants: 12, scenario: 'hospital-chased' });
    for (let turn = 0; turn < 200; turn++) {
      if (state.encounter) return 'caught';
      if (playerOf(state).location === null) return 'out';
      if ((flightOf(state, 0)?.pursuer ?? null) === null) return 'lost';
      state = accept(step(state, next(state)));
    }
    throw new Error(`The chase of seed ${seed} does not end`);
  }
  const firstOf = (state: GameState, action: Parameters<typeof walkFor>[1]) => walkFor(state, action)[0] as Action;

  it('ends in being caught for whoever stops, turns back or dawdles', () => {
    for (const seed of range(20)) {
      expect(run(seed, () => ({ type: 'rest' }))).toBe('caught');
      expect(run(seed, (state) => firstOf(state, go('basement-corridor')))).toBe('caught');
      const ways = ['forward', 'back', 'left', 'right'] as const;
      const pace = (state: GameState): Action => {
        const way = ways.find((one) => {
          const result = step(state, { type: 'step', way: one });
          return result.ok && playerOf(result.state).location?.room === playerOf(state).location?.room;
        });
        return { type: 'step', way: way ?? 'forward' };
      };
      expect(run(seed, pace)).toBe('caught');
    }
  });

  it('can end either way for whoever keeps walking to the exit', () => {
    const ends = range(40).map((seed) => run(seed, (state) => firstOf(state, LEAVE)));
    expect(new Set(ends)).toEqual(new Set(['out', 'caught', 'lost']));
  });
});

it('plays back from a replay with steps, turns, a search, a chase and leaving', () => {
  const options = { contestants: 12, scenario: 'hospital-chased' } as const;
  const done = new Set<string>();
  for (const seed of range(12)) {
    let state = createGame(seed, options);
    let replay = startReplay({ commit: 'a', isDirty: false }, seed, options, state);
    const act = (action: Action) => {
      const from = playerOf(state).location;
      state = accept(step(state, action));
      replay = recordAction(replay, action, state);
      done.add(action.type);
      if (from && !playerOf(state).location) done.add('out');
    };
    if (flightOf(state, 0)?.pursuer != null) done.add('chased');
    for (let turn = 0; turn < 150 && !state.outcome && playerOf(state).location; turn++) {
      const choices = encounterChoices(state);
      const isChased = (flightOf(state, 0)?.pursuer ?? null) !== null;
      const unopened = walkView(state)?.things.find(({ isOpened }) => !isOpened);
      if (choices.length > 0) act(choices.find(({ type }) => type === 'flee') ?? (choices[0] as Action));
      else act(walkFor(state, unopened && !isChased ? { type: 'inspect', thing: unopened.id } : LEAVE)[0] as Action);
    }
    const parsed = parseReplay(JSON.stringify(replay));
    if (!parsed.ok) throw new Error(parsed.error);
    const playback = playReplay(parsed.replay);
    expect(playback.divergence).toBeNull();
    expect(playback.lastGood).toBe(replay.actions.length);
    expect(playback.state).toStrictEqual(state);
  }
  for (const what of ['step', 'turn', 'inspect', 'chased', 'out']) expect(done, what).toContain(what);
});
