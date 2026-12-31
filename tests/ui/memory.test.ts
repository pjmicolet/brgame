import { describe, expect, it } from 'vitest';
import {
  actionCost,
  createGame,
  step,
  terrainAt,
  visibleScene,
  visibleSites,
  type Action,
  type Contestant,
  type ContestantEvent,
  type GameState,
  type Item,
  type Position,
  type Scene,
  type Site,
} from '../../src/sim/index.ts';
import { NO_MEMORY, remember, rememberAction, type Memory } from '../../src/ui/memory.ts';
import { playerEvents } from '../../src/ui/messages.ts';
import { noteAt } from '../../src/ui/notes.ts';
import { describeSeen } from '../../src/ui/text.ts';
import { tracesIn, visitTo } from '../../src/ui/visits.ts';

const TIN: Item = { kind: 'food', type: 'tinned-food', owner: null };
const AXE: Item = { kind: 'weapon', type: 'axe', owner: null };
const LOT = 0;
const CACHE = 1;

const playerOf = (state: GameState) => state.contestants[state.playerId] as Contestant;

/** Making an island is slow, and nothing here changes one, so every game starts from the same. */
const BASE = createGame(1, { contestants: 1 });

/** A lone player standing on a building, with a hidden cache two tiles east. */
function game(lotItems: Item[], cacheItems: Item[]): GameState {
  const place = playerOf(BASE).position;
  const site = (id: number, kind: Site['kind'], x: number, items: Item[]): Site => ({
    id,
    kind,
    position: { x: place.x + x, y: place.y },
    items,
  });
  return { ...BASE, sites: [site(LOT, 'lot', 0, lotItems), site(CACHE, 'cache', 2, cacheItems)] };
}

/** Act and update the memory the way the scene does. */
function act(state: GameState, memory: Memory, action: Action): [GameState, Memory] {
  const { position: place } = playerOf(state);
  const time = state.time + actionCost(playerOf(state), action);
  const result = step(state, action);
  if (!result.ok) throw new Error(result.reason);
  const { playerId } = result.state;
  const sites = visibleSites(result.state, playerId);
  const scene = visibleScene(result.state, playerId);
  const events = playerEvents(result.state, result.events);
  return [result.state, remember(memory, events, { place, time, sites, scene })];
}

function play(state: GameState, actions: readonly Action[], memory = NO_MEMORY): [GameState, Memory] {
  for (const action of actions) [state, memory] = act(state, memory, action);
  return [state, memory];
}

const sceneOf = (state: GameState) => visibleScene(state, state.playerId) as Scene;

/** Go through everything in the room the player is in. */
const searchRoom = (state: GameState): Action[] =>
  sceneOf(state).things.map(({ id }) => ({ type: 'inspect', thing: id }));

const at = (state: GameState, x: number): Position => ({
  x: playerOf(state).position.x + x,
  y: playerOf(state).position.y,
});

const inspected = (changes: object): ContestantEvent => ({
  type: 'inspected',
  contestantId: 0,
  thing: 0,
  thingKind: 'bush',
  found: [],
  wasOpened: false,
  discovered: [],
  pickedClean: false,
  ...changes,
});

describe('automatic notes', () => {
  const here = { x: 5, y: 5 };

  it('follow a player through a building, room by room', () => {
    let [state, memory] = play(game([TIN], []), [{ type: 'enter' }]);
    const { placeKind, doors } = sceneOf(state);
    const note = () => noteAt(memory.notes, at(state, 0), 'automatic');
    expect(note()).toMatchObject({ kind: 'lot', inside: placeKind, taken: [], searched: 'nothing' });

    for (const room of doors) {
      [state, memory] = play(state, searchRoom(state), memory);
      expect(note()?.source === 'automatic' && note()).toMatchObject({ searched: 'some' });
      [state, memory] = play(state, [{ type: 'go', room }], memory);
      if (sceneOf(state).room !== doors.at(-1)) {
        [state, memory] = play(state, [...searchRoom(state), { type: 'go', room: 0 }], memory);
      }
    }
    [state, memory] = play(state, searchRoom(state), memory);
    expect(note()).toMatchObject({ searched: 'everything' });
  });

  it('say what was taken and how much was searched, but not what may have been missed', () => {
    const note = {
      source: 'automatic',
      place: here,
      kind: 'lot',
      inside: 'house',
      taken: ['tinned-food'],
      searched: 'everything',
      seenAt: 10,
    } as const;
    expect(describeSeen(note, 200)).toBe('House. Took tinned food. All searched.');
    const much = { ...note, taken: ['tinned-food', 'crossbow', 'frying-pan', 'fruit'] as const };
    expect(describeSeen(much, 194)).toBe('House. Took 4 things. All searched.');
    expect(describeSeen({ ...note, inside: null, taken: [], searched: 'nothing' }, 200)).toBe(
      'Building. Not searched yet.',
    );
  });

  it('record hidden places when they come to light, and ground while it is picked clean', () => {
    const there = { x: 7, y: 5 };
    const cache = { id: CACHE, kind: 'cache', position: there } as const;
    const scan: ContestantEvent = { type: 'scanned', contestantId: 0, discovered: [CACHE] };
    const moment = { place: here, time: 30, sites: [cache], scene: null };
    const { notes } = remember(NO_MEMORY, [scan], moment);
    expect(notes).toMatchObject([{ place: there, kind: 'cache', searched: 'nothing', seenAt: 30 }]);

    const plants = { kind: 'food', type: 'wild-plants', owner: null };
    const after = (event: object, memory = NO_MEMORY) => remember(memory, [inspected(event)], moment);
    expect(after({ found: [plants] }).notes).toEqual([]);
    expect(after({}).notes).toEqual([]);
    const picked = after({ pickedClean: true });
    expect(picked.notes).toMatchObject([{ place: here, kind: 'ground', searched: 'picked-clean' }]);
    expect(after({ found: [plants] }, picked).notes).toEqual([]);
  });

  it('list everything that came out of a cache at once', () => {
    let state = game([], [TIN, TIN]);
    const there = at(state, 2);
    state = { ...state, contestants: state.contestants.map((c) => ({ ...c, position: there, discovered: [CACHE] })) };
    const entered = play(state, [{ type: 'enter' }]);
    const [after, memory] = play(entered[0], searchRoom(entered[0]), entered[1]);
    expect(noteAt(memory.notes, at(after, 0), 'automatic')).toMatchObject({ kind: 'cache', taken: [TIN.type, TIN.type] });
  });

  it('do not depend on contents the player has not found', () => {
    // The two islands differ only in what is left behind after the same finds.
    let [compared, differing] = [0, 0];
    for (let seed = 0; seed < 40; seed++) {
      const withRng = (state: GameState): GameState => ({
        ...state,
        seed,
        rng: { ...state.rng, a: seed },
      });
      let [poor, poorMemory] = play(withRng(game([], [])), [{ type: 'enter' }]);
      let [rich, richMemory] = play(withRng(game([TIN, AXE, TIN], [AXE, AXE])), [{ type: 'enter' }]);
      expect(richMemory).toEqual(poorMemory);
      for (const action of [...searchRoom(poor), { type: 'leave' }, { type: 'scan' }] as Action[]) {
        const carried = playerOf(rich).items.length;
        [poor, poorMemory] = act(poor, poorMemory, action);
        [rich, richMemory] = act(rich, richMemory, action);
        // Once something is found, the two differ in what the player knows as well.
        if (playerOf(rich).items.length !== carried) {
          differing++;
          break;
        }
        expect(richMemory).toEqual(poorMemory);
        compared++;
      }
    }
    expect(compared).toBeGreaterThan(40);
    expect(differing).toBeGreaterThan(0);
  });

  it('do not change when someone else goes through a place the player knows', () => {
    let [state, memory] = play(game([TIN, AXE], [AXE]), [{ type: 'enter' }]);
    const [first, second] = searchRoom(state) as [Action, Action];
    [state, memory] = play(state, [first, { type: 'leave' }], memory);

    const saved = JSON.stringify(memory);
    const { place, things } = visibleSceneOnReturn(state);
    const opened = things.map(({ id }) => id);
    const emptied = state.sites.map((site) => ({ ...site, items: [] }));
    state = { ...state, sites: emptied, traces: { ...state.traces, [place]: { ...state.traces[place], opened } } as GameState['traces'] };
    for (const action of [
      { type: 'rest' },
      { type: 'move', direction: 'north' },
      { type: 'move', direction: 'south' },
      { type: 'eat' },
    ] satisfies Action[]) {
      [state, memory] = act(state, memory, action);
      expect(JSON.stringify(memory)).toBe(saved);
    }

    // On going back in, the player sees that things were opened. The map still tells only what
    // they did themselves.
    expect(tracesIn(memory.visits, visibleSceneOnReturn(state))).toBe('someone-came-back');
    [state, memory] = act(state, memory, { type: 'enter' });
    expect(tracesIn(memory.visits, sceneOf(state))).toBe('none');
    expect(noteAt(memory.notes, at(state, 0), 'automatic')).toMatchObject({ searched: 'some' });
    [state, memory] = act(state, memory, second);
    expect(tracesIn(memory.visits, sceneOf(state))).toBe('none');
  });

  it('mark a hidden place that someone told the player about', () => {
    const state = game([], [AXE]);
    const { position } = state.sites[CACHE] as Site;
    const seen = { kind: 'hidden-place', site: CACHE, siteKind: 'cache', position } as const;
    const told = { type: 'told-seen', contestantId: state.playerId, otherId: 9, seen } as const;
    const moment = { place: at(state, 0), time: 5, sites: state.sites, scene: null };
    const { notes } = remember(NO_MEMORY, [told], moment);
    expect(noteAt(notes, position, 'automatic')).toMatchObject({ kind: 'cache', searched: 'nothing', seenAt: 5 });
  });
});

/** A lone player who has gone into a stretch of forest. */
function inForest(): GameState {
  const { map } = BASE;
  const row = Array.from({ length: map.height }, (_, y) => y).find((y) => terrainAt(map, { x: map.width >> 1, y }) === 'forest') as number;
  const position = { x: map.width >> 1, y: row };
  const contestants = BASE.contestants.map((one) => ({ ...one, position }));
  const result = step({ ...BASE, sites: [], contestants }, { type: 'enter' });
  if (!result.ok) throw new Error(result.reason);
  return result.state;
}

describe('searching a whole spot', () => {
  it('remembers everything that was gone through', () => {
    const before = inForest();
    const result = step(before, { type: 'search-around' });
    if (!result.ok) throw new Error(result.reason);
    const searched = playerEvents(result.state, result.events).flatMap((event) => (event.type === 'inspected' ? [event.thing] : []));
    expect(searched.length).toBeGreaterThan(1);
    const memory = rememberAction(NO_MEMORY, before, { type: 'search-around' }, result);
    const { place } = sceneOf(result.state);
    expect(visitTo(memory.visits, place).searched).toEqual(searched);
    expect(tracesIn(memory.visits, sceneOf(result.state))).toBe('none');
  });

  it('dates the note after the last thing', () => {
    const state = inForest();
    const events = [inspected({ thing: 0 }), inspected({ thing: 1 }), inspected({ thing: 2, pickedClean: true })];
    const { notes } = rememberAction(NO_MEMORY, state, { type: 'search-around' }, { state, events });
    const each = actionCost(playerOf(state), { type: 'search-around' });
    expect(noteAt(notes, playerOf(state).position, 'automatic')).toMatchObject({ searched: 'picked-clean', seenAt: state.time + 3 * each });
  });
});

/** What the player would see on going in. */
function visibleSceneOnReturn(state: GameState): Scene {
  const result = step(state, { type: 'enter' });
  if (!result.ok) throw new Error(result.reason);
  return sceneOf(result.state);
}
