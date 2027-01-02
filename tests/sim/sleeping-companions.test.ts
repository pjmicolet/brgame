import { describe, expect, it } from 'vitest';
import { CONFIG, createGame, DIRECTIONS, isWalkable, nextTile, playReplay, quadrantAt, recordAction, sleepersLeftBehind, startReplay, step, terrainAt, type Action, type Direction, type GameState } from '../../src/sim/index.ts';
import { wake } from '../../src/sim/actions.ts';
import { required } from '../../src/sim/assert.ts';
import { describePlace, placeOfSite } from '../../src/sim/places.ts';
import { factsOf } from '../../src/sim/facts.ts';
import { groupOf, unite } from '../../src/sim/groups.ts';
import { distance } from '../../src/sim/map.ts';
import { memoriesOf } from '../../src/sim/memories.ts';
import { considerOthers } from '../../src/sim/social/considering.ts';
import { copyState } from '../../src/sim/step.ts';
import { playerInRoom } from '../../src/sim/walking.ts';
import type { Contestant, DraftState } from '../../src/sim/types.ts';
import { accept, deepFreeze, patchContestant, perform, soloGame } from './helpers.ts';
import { ASLEEP, HERE, HOUR, person, scene, STILL, type Changes, type Npc } from './people.ts';

const MOVE: Action = { type: 'move', direction: 'south' };
const WAKE: Action = { type: 'wake-companions' };
const LEAVE: Action = { type: 'leave-asleep' };
const DAWN = CONFIG.time.hoursPerDay * HOUR;
const SIGHT = CONFIG.social.sight;
const south = (steps: number) => ({ x: HERE.x, y: HERE.y + steps });

/** The player in a meadow with companions, who sleep beside them unless they say otherwise. */
function camp(others: Changes[] = [{}, {}], player: Partial<Contestant> = {}): DraftState {
  const draft = scene(others.map((changes, i) => person(i + 1, { ...ASLEEP, ...changes })), player);
  unite(draft, [0, ...others.map((_, i) => i + 1)]);
  return draft;
}
const npc = (state: GameState, id: number) => state.contestants[id] as Npc;
const isAsleep = (state: GameState, id: number) => npc(state, id).activity?.action.type === 'sleep';
const isHurtBy = (state: GameState, id: number) => memoriesOf(npc(state, id).mind).some(({ kind, who }) => kind === 'left-asleep' && who === 0);
const reasonFor = (state: GameState, action: Action) => {
  const result = step(state, action);
  return result.ok ? null : result.reason;
};

/** The first companion wakes up with the player at this distance. */
function wakesUp(state: GameState, steps: number): DraftState {
  const draft = copyState(patchContestant(state, 0, { position: south(steps) }));
  draft.contestants[1] = wake(npc(draft, 1), draft.time).contestant;
  considerOthers(draft, 1);
  return draft;
}

describe('walking away from companions who sleep', () => {
  it('names all of them at once', () => {
    expect(sleepersLeftBehind(deepFreeze(camp()), MOVE)).toEqual([1, 2]);
  });

  it('names nobody who is awake', () => {
    expect(sleepersLeftBehind(camp([{}, STILL]), MOVE)).toEqual([1]);
    expect(sleepersLeftBehind(camp([STILL, STILL]), MOVE)).toEqual([]);
  });

  it('names nobody who is not a companion', () => {
    expect(sleepersLeftBehind({ ...camp(), groups: [] }, MOVE)).toEqual([]);
  });

  it('only counts those who are beside the player', () => {
    const near = CONFIG.npc.nearPlayerSteps;
    expect(sleepersLeftBehind(camp([{ position: south(-near) }]), MOVE)).toEqual([1]);
    expect(sleepersLeftBehind(camp([{ position: south(-near - 1) }]), MOVE)).toEqual([]);
  });

  it('is not walking up to them, or staying', () => {
    expect(sleepersLeftBehind(camp([{ position: south(2) }]), MOVE)).toEqual([]);
    for (const action of [{ type: 'rest' }, { type: 'scan' }, { type: 'enter' }] as const) expect(sleepersLeftBehind(camp(), action)).toEqual([]);
  });

  it('is not trying what is impossible', () => {
    const draft = camp();
    const walled = { ...draft, map: { ...draft.map, rows: draft.map.rows.map((row, y) => (y === HERE.y + 1 ? '~'.repeat(row.length) : row)) } };
    expect(reasonFor(walled, MOVE)).toBe('blocked');
    expect(sleepersLeftBehind(walled, MOVE)).toEqual([]);
  });

  it('asks again after a rest', () => {
    const { state } = perform(camp(), { type: 'rest' });
    expect(sleepersLeftBehind(state, MOVE)).toEqual([1, 2]);
  });

  it('is not held against a player who never decided to leave them', () => {
    const { state } = perform(camp(), MOVE);
    expect(isHurtBy(wakesUp(state, SIGHT + 1), 1)).toBe(false);
  });
});

describe('getting out of danger', () => {
  const closing = (hours: number, player: Partial<Contestant> = {}): GameState =>
    ({ ...camp([{}], player), time: DAWN - hours * HOUR, zones: { active: [], announced: [quadrantAt(HERE)] } });

  it('leaves no time for it while someone is there', () => {
    const encounter = { other: 2, stage: 'noticed', isWatched: false, cameToTalk: false, asked: [], fight: null, talk: null } as unknown as GameState['encounter'];
    expect(sleepersLeftBehind({ ...camp([{}]), encounter }, MOVE)).toEqual([]);
    expect(sleepersLeftBehind({ ...camp([{}]), sightings: [2] }, MOVE)).toEqual([]);
  });

  it('leaves no time for it on the run', () => {
    const flight = { runner: 0, from: 2, since: 0, pursuer: null, rooms: 0, reasons: [] };
    expect(sleepersLeftBehind({ ...camp([{}]), flights: [flight] }, MOVE)).toEqual([]);
  });

  it('leaves no time for it where the land closes soon', () => {
    const { ownWayOutHours } = CONFIG.npc;
    expect(sleepersLeftBehind(closing(ownWayOutHours), MOVE)).toEqual([]);
    expect(sleepersLeftBehind(closing(ownWayOutHours + 1), MOVE)).toEqual([1]);
  });

  it('is not needed there with an open collar', () => {
    expect(sleepersLeftBehind(closing(1, { collar: 'disarmed' }), MOVE)).toEqual([1]);
  });
});

describe('a large place', () => {
  const game = soloGame(1);
  const site = required(game.sites.find(({ kind }) => kind === 'hospital'), 'There is no hospital');
  const place = describePlace(game, placeOfSite(site));
  const inside = (player: Partial<Contestant>): GameState => {
    const { position } = site;
    const draft = camp([{ position, location: { place: place.id, room: 0 } }], { position, location: playerInRoom(game, place, 0), ...player });
    return { ...draft, seed: game.seed, map: game.map, sites: game.sites };
  };
  const steps = (['forward', 'right', 'back', 'left'] as const).map((way) => ({ type: 'step', way }) as const);

  it('asks at the door, and not within the room', () => {
    const start = inside({});
    const open = steps.filter((action) => reasonFor(start, action) === null);
    const isSameRoom = (action: Action) => accept(step(start, action)).contestants[0]?.location?.room === 0;
    expect(open.some(isSameRoom)).toBe(true);
    for (const action of open) expect(sleepersLeftBehind(start, action)).toEqual(isSameRoom(action) ? [] : [1]);
  });

  it('asks outside before going in without them', () => {
    const { position } = site;
    const draft = camp([{ position }], { position, discovered: [site.id] });
    expect(sleepersLeftBehind({ ...draft, seed: game.seed, map: game.map, sites: game.sites }, { type: 'enter' })).toEqual([1]);
  });
});

describe('waking them', () => {
  it('takes a minute, and keeps the good of their sleep', () => {
    const tired = camp([{ fatigue: 12 * HOUR }]);
    const { state, events } = perform(tired, WAKE);
    expect(state.time - tired.time).toBe(CONFIG.actions.wakeMinutes * 60);
    expect(events).toContainEqual({ type: 'woke-companions', contestantId: 0, companions: [1] });
    expect(isAsleep(state, 1)).toBe(false);
    expect(npc(state, 1).fatigue).toBeLessThan(12 * HOUR);
  });

  it('has them follow', () => {
    let state: GameState = camp();
    for (const action of [WAKE, MOVE, MOVE, MOVE, MOVE]) state = accept(step(state, action));
    for (const id of [1, 2]) expect(npc(state, id).position.y).toBeGreaterThan(HERE.y);
  });

  it('needs someone who sleeps nearby', () => {
    expect(reasonFor(camp([STILL]), WAKE)).toBe('out-of-reach');
    expect(reasonFor(camp([{ position: south(CONFIG.npc.nearPlayerSteps + 1) }]), WAKE)).toBe('out-of-reach');
  });
});

describe('staying up once woken', () => {
  const { staysUpAfterWakingHours } = CONFIG.npc;
  const REST: Action = { type: 'rest' };
  /** No dawn wakes them because their own area will close. */
  const SEEDS = [2, 3, 7, 9, 11];

  const companionsOf = (state: GameState) => required(groupOf(state, state.playerId), 'No group').members.filter((id) => id !== state.playerId);
  const sleepersIn = (state: GameState, ids: number[]) => ids.filter((id) => isAsleep(state, id));

  /** The player wakes two companions who were this tired. */
  function woken(seed: number, hoursAwake: number): GameState {
    const start = createGame(seed, { contestants: 12, scenario: 'companions-asleep' });
    const tired = companionsOf(start).reduce<GameState>((state, id) => patchContestant(state, id, { fatigue: hoursAwake * HOUR }), start);
    return perform(tired, WAKE).state;
  }
  const act = (start: GameState, ...actions: Action[]) => actions.reduce((state, action) => perform(state, action).state, start);

  const STEPS = 4;
  function isOpen({ map, contestants, playerId }: GameState, direction: Direction): boolean {
    let { position } = required(contestants[playerId], 'No player');
    for (let i = 0; i < STEPS; i++) {
      position = nextTile(position, direction);
      if (!isWalkable(terrainAt(map, position))) return false;
    }
    return true;
  }

  it.each(SEEDS)('has them come along however tired they are, seed %i', (seed) => {
    for (const hoursAwake of [18, 28]) {
      const start = woken(seed, hoursAwake);
      const direction = required(DIRECTIONS.find((one) => isOpen(start, one)), 'There is no way to go');
      const state = act(start, ...Array.from({ length: STEPS }, () => ({ type: 'move', direction }) as const));
      const companions = companionsOf(state);
      const player = required(state.contestants[state.playerId], 'No player');
      expect(sleepersIn(state, companions)).toEqual([]);
      for (const id of companions) expect(distance(npc(state, id).position, player.position)).toBeLessThanOrEqual(CONFIG.npc.nearPlayerSteps);
    }
  });

  it.each(SEEDS)('lasts for some hours, seed %i', (seed) => {
    let state = woken(seed, 20);
    const companions = companionsOf(state);
    const until = state.time + staysUpAfterWakingHours * HOUR;
    while (state.time < until) {
      expect(sleepersIn(state, companions)).toEqual([]);
      state = act(state, REST);
    }
    state = act(state, REST, REST);
    expect(sleepersIn(state, companions)).not.toEqual([]);
  });

  it('does not keep them from sleeping when the player does', () => {
    const state = act(woken(1, 18), { type: 'sleep', hours: 2 });
    expect(sleepersIn(state, [1, 2])).not.toEqual([]);
  });

  it('does not hold once they have left the group', () => {
    const state = act({ ...woken(1, 18), groups: [] }, REST);
    expect(sleepersIn(state, [1, 2])).not.toEqual([]);
  });

  it('does not keep the exhausted from collapsing', () => {
    const start = woken(1, 18);
    const exhausted = patchContestant(start, 1, { fatigue: CONFIG.sleep.exhaustedAfterHours * HOUR - 1 });
    expect(sleepersIn(act(exhausted, REST), [1, 2])).toEqual([1]);
  });
});

describe('leaving them on purpose', () => {
  it('takes no time, moves nobody and settles the question', () => {
    const start = camp();
    const { state, events } = perform(start, LEAVE);
    expect(events).toEqual([{ type: 'left-asleep', contestantId: 0, companions: [1, 2] }]);
    expect(state.time).toBe(start.time);
    expect(state.contestants.map(({ position }) => position)).toEqual([HERE, HERE, HERE]);
    expect([1, 2].every((id) => isAsleep(state, id))).toBe(true);
    expect(sleepersLeftBehind(state, MOVE)).toEqual([]);
    expect(reasonFor(state, LEAVE)).toBe('out-of-reach');
  });

  it('means nothing to them while they sleep', () => {
    const { state } = perform(perform(camp(), LEAVE).state, MOVE);
    expect(isHurtBy(state, 1)).toBe(false);
    expect(npc(state, 1).mind.feelings).toEqual(npc(camp(), 1).mind.feelings);
  });

  it('is remembered by whoever wakes up alone', () => {
    const { state } = perform(camp(), LEAVE);
    const after = wakesUp(state, SIGHT + 1);
    expect(isHurtBy(after, 1)).toBe(true);
    expect(after.history).toContainEqual(expect.objectContaining({ who: 1, type: 'woke-alone', with: [0] }));
    expect(npc(after, 1).mind).not.toHaveProperty('isLeftAsleep');
    expect(factsOf(after, 1, null).leftAsleep).toBe(true);
    const talk = { with: 1, time: after.time, outcome: 'stays', said: [], moved: [] } as unknown as GameState['talks'][number];
    expect(factsOf({ ...after, talks: [talk] }, 1, null).leftAsleep).toBe(false);
  });

  it('comes to light only when their sleep is over', () => {
    let state: GameState = patchContestant(perform(camp([{}]), LEAVE).state, 0, { position: south(SIGHT + 1) });
    while (isAsleep(state, 1)) {
      expect(isHurtBy(state, 1)).toBe(false);
      state = perform(state, { type: 'rest' }).state;
    }
    // At the very moment when they wake, it is the player's turn first.
    expect(isHurtBy(perform(state, { type: 'rest' }).state, 1)).toBe(true);
  });

  it('is never found out if the player has come back', () => {
    const { state } = perform(camp(), LEAVE);
    const after = wakesUp(state, SIGHT);
    expect(isHurtBy(after, 1)).toBe(false);
    expect(after.history.some(({ type }) => type === 'woke-alone')).toBe(false);
  });

  it('is remembered although they have lost each other for good', () => {
    const { state } = perform(camp(), LEAVE);
    expect(isHurtBy(wakesUp({ ...state, groups: [] }, SIGHT + 1), 1)).toBe(true);
  });

  it('is asked again once they have been together and sleep again', () => {
    const together = wakesUp(perform(camp(), LEAVE).state, 0);
    together.contestants[1] = { ...npc(together, 1), ...ASLEEP };
    expect(sleepersLeftBehind(together, MOVE)).toEqual([1]);
  });
});

it('is the same again in a replay', () => {
  const options = { scenario: 'companions-asleep' } as const;
  let state = createGame(1, options);
  let replay = startReplay({ commit: 'test', isDirty: false }, 1, options, state);
  for (const action of [LEAVE, MOVE, { type: 'move', direction: 'north' }, WAKE, MOVE] as const) {
    state = accept(step(state, action));
    replay = recordAction(replay, action, state);
  }
  expect(playReplay(replay)).toMatchObject({ divergence: null, state });
});
