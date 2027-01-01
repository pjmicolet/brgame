import { describe, expect, it } from 'vitest';
import {
  createGame,
  isWalkable,
  step,
  terrainAt,
  visibleScene,
  walkView,
  type Action,
  type Contestant,
  type GameState,
  type Scene,
} from '../../src/sim/index.ts';
import { describeRejection } from '../../src/ui/messages.ts';
import { PlaceMode } from '../../src/ui/placeMode.ts';
import { choiceNote, describeAhead } from '../../src/ui/thingLabel.ts';
import { NO_VISITS } from '../../src/ui/visits.ts';

const playerOf = (state: GameState) => state.contestants[state.playerId] as Contestant;
const sceneOf = (state: GameState) => visibleScene(state, state.playerId) as Scene;

function take(state: GameState, ...actions: Action[]): GameState {
  return actions.reduce((before, action) => {
    const result = step(before, action);
    if (!result.ok) throw new Error(result.reason);
    return result.state;
  }, state);
}

function outdoors(): GameState {
  const base = createGame(3, { contestants: 1 });
  const { width, height } = base.map;
  const taken = new Set(base.sites.map(({ position }) => position.y * width + position.x));
  const tile = Array.from({ length: width * height }, (_, i) => i).find(
    (i) => !taken.has(i) && isWalkable(terrainAt(base.map, { x: i % width, y: Math.floor(i / width) })),
  ) as number;
  const position = { x: tile % width, y: Math.floor(tile / width) };
  const player = playerOf(base);
  return { ...base, contestants: [{ ...player, position, location: { place: `tile:${tile}`, room: 0 } }] };
}

/** What the label of one thing says, when it is pointed at. */
function noteOn(state: GameState, thing: number): string {
  const mode = new PlaceMode();
  mode.update(state);
  for (let i = 0; i < 30; i++) {
    mode.jump(1);
    const choice = mode.choice(NO_VISITS);
    if (choice?.action.type === 'inspect' && choice.action.thing === thing) return choiceNote(playerOf(state), choice);
  }
  throw new Error('Cannot point at it');
}

/** The same state, with everything in the room opened by somebody else. */
function openedByOthers(state: GameState): GameState {
  const { place } = sceneOf(state);
  const opened = sceneOf(state).things.map(({ id }) => id);
  return { ...state, traces: { ...state.traces, [place]: { since: state.time, opened, searched: [] } } as unknown as GameState['traces'] };
}

describe.each([
  ['a room', () => createGame(1, { contestants: 12, scenario: 'room-kitchen' })],
  ['outdoors', outdoors],
])('the time on the label in %s', (_, start) => {
  const state = start();
  const [{ id }] = sceneOf(state).things as [Scene['things'][number]];

  it('is there for what is untouched, or opened only by others', () => {
    expect(noteOn(state, id)).toMatch(/min$/);
    const others = openedByOthers(state);
    expect(sceneOf(others).things[0]).toMatchObject({ isOpened: true, isSearched: false });
    expect(noteOn(others, id)).toMatch(/min$/);
  });

  it('gives way to "already seen" once the player has searched it, and trying takes no time', () => {
    const after = take(state, { type: 'inspect', thing: id });
    expect(noteOn(after, id)).toBe('already seen');
    const again = step(after, { type: 'inspect', thing: id });
    expect(again).toMatchObject({ ok: false, reason: 'already-searched' });
    expect(describeRejection('already-searched')).toBe('You have already been through that.');
  });
});

describe('the label in a large place', () => {
  const ward = createGame(1, { contestants: 12, scenario: 'hospital-ward' });
  const state = take(ward, { type: 'turn', facing: 'east' }, { type: 'step', way: 'forward' }, { type: 'step', way: 'forward' });
  const view = walkView(state) as NonNullable<ReturnType<typeof walkView>>;
  const ahead = (changes: { isOpened: boolean; isSearched: boolean }) =>
    describeAhead({ ...view, things: view.things.map((thing) => ({ ...thing, ...changes })) }, playerOf(state));

  it('tells untouched, opened by others and searched by the player apart', () => {
    expect(ahead({ isOpened: false, isSearched: false })).toEqual({ text: 'Cabinet', note: expect.stringMatching(/min$/) });
    expect(ahead({ isOpened: true, isSearched: false })).toEqual({ text: 'Cabinet, opened', note: expect.stringMatching(/min$/) });
    expect(ahead({ isOpened: true, isSearched: true })).toEqual({ text: 'Cabinet', note: 'already seen' });
  });

  it('says "already seen" after a real search', () => {
    const after = take(state, { type: 'inspect', thing: view.facedThing as number });
    expect(describeAhead(walkView(after) as typeof view, playerOf(after))?.note).toBe('already seen');
  });
});
