import { describe, expect, it } from 'vitest';
import {
  actionCost,
  createGame,
  step,
  visibleSites,
  type Action,
  type Contestant,
  type ContestantEvent,
  type GameState,
  type Item,
  type Position,
  type Site,
} from '../../src/sim/index.ts';
import { remember } from '../../src/ui/memory.ts';
import { playerEvents } from '../../src/ui/messages.ts';
import { NO_NOTES, noteAt, type MapNotes } from '../../src/ui/notes.ts';
import { describeSeen } from '../../src/ui/text.ts';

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

/** Act and update the map the way the scene does. */
function act(state: GameState, notes: MapNotes, action: Action): [GameState, MapNotes] {
  const { position: place } = playerOf(state);
  const time = state.time + actionCost(playerOf(state), action);
  const result = step(state, action);
  if (!result.ok) throw new Error(result.reason);
  const sites = visibleSites(result.state, result.state.playerId);
  const events = playerEvents(result.state, result.events);
  return [result.state, remember(notes, events, { place, time, sites })];
}

/** Play the same actions, each on the state left by the one before. */
function play(state: GameState, actions: readonly Action[]): MapNotes {
  let notes = NO_NOTES;
  for (const action of actions) [state, notes] = act(state, notes, action);
  return notes;
}

const at = (state: GameState, x: number): Position => ({
  x: playerOf(state).position.x + x,
  y: playerOf(state).position.y,
});

const searched = (changes: object): ContestantEvent => ({
  type: 'searched',
  contestantId: 0,
  found: null,
  discovered: [],
  pickedClean: false,
  ...changes,
});

describe('automatic notes', () => {
  const here = { x: 5, y: 5 };
  const lot = { id: LOT, kind: 'lot', position: here } as const;

  it('record what was taken, how the last search went and when', () => {
    let notes = remember(NO_NOTES, [searched({ found: TIN })], { place: here, time: 10, sites: [lot] });
    expect(noteAt(notes, here, 'automatic')).toEqual({
      source: 'automatic',
      place: here,
      kind: 'lot',
      taken: ['tinned-food'],
      lastSearch: 'found',
      seenAt: 10,
    });
    notes = remember(notes, [searched({})], { place: here, time: 20, sites: [lot] });
    const note = noteAt(notes, here, 'automatic');
    expect(note).toMatchObject({ taken: ['tinned-food'], lastSearch: 'nothing', seenAt: 20 });
    expect(note && describeSeen(note, 200)).toBe('Building. Took tinned food. No more found.');
    const much = note && { ...note, taken: ['tinned-food', 'crossbow', 'frying-pan', 'fruit'] as const };
    expect(much && describeSeen(much, 194)).toBe('Building. Took 4 things. No more found.');
  });

  it('record hidden places when they come to light, and ground while it is picked clean', () => {
    const there = { x: 7, y: 5 };
    const cache = { id: CACHE, kind: 'cache', position: there } as const;
    const scan: ContestantEvent = { type: 'scanned', contestantId: 0, discovered: [CACHE] };
    const moment = { place: here, time: 30, sites: [cache] };
    const notes = remember(NO_NOTES, [scan], moment);
    expect(notes).toMatchObject([{ place: there, kind: 'cache', lastSearch: 'never', seenAt: 30 }]);

    const plants = { kind: 'food', type: 'wild-plants', owner: null };
    expect(remember(NO_NOTES, [searched({ found: plants })], moment)).toEqual([]);
    expect(remember(NO_NOTES, [searched({})], moment)).toEqual([]);
    const picked = remember(NO_NOTES, [searched({ pickedClean: true })], moment);
    expect(picked).toMatchObject([{ place: here, kind: 'ground', lastSearch: 'picked-clean' }]);
    expect(remember(picked, [searched({ found: plants })], moment)).toEqual([]);
  });

  it('do not depend on contents the player has not seen', () => {
    // The two islands differ only in what is left behind after the same finds.
    const actions: Action[] = [{ type: 'search' }, { type: 'scan' }, { type: 'scan' }];
    for (let seed = 0; seed < 40; seed++) {
      const withRng = (state: GameState): GameState => ({ ...state, rng: { ...state.rng, a: seed } });
      const poor = withRng(game([TIN], []));
      const rich = withRng(game([TIN, AXE, TIN], [AXE, AXE]));
      expect(play(rich, actions)).toEqual(play(poor, actions));
    }
  });

  it('do not change when someone else empties a place the player knows', () => {
    let state = game([TIN, AXE], [AXE]);
    let notes = NO_NOTES;
    for (let i = 0; i < 12 && playerOf(state).discovered.length === 0; i++) {
      [state, notes] = act(state, notes, { type: 'search' });
    }
    expect(noteAt(notes, at(state, 2), 'automatic')).toMatchObject({ lastSearch: 'never' });

    const saved = JSON.stringify(notes);
    const emptied = { ...state, sites: state.sites.map((site) => ({ ...site, items: [] })) };
    for (const action of [
      { type: 'rest' },
      { type: 'scan' },
      { type: 'move', direction: 'north' },
      { type: 'move', direction: 'south' },
      { type: 'eat' },
    ] satisfies Action[]) {
      [state, notes] = act(state === emptied ? state : { ...state, sites: emptied.sites }, notes, action);
      expect(JSON.stringify(notes)).toBe(saved);
    }
    // Only searching the place again brings its note up to date.
    [state, notes] = act(state, notes, { type: 'search' });
    expect(noteAt(notes, at(state, 0), 'automatic')).toMatchObject({ lastSearch: 'nothing' });
  });
});
