import { describe, expect, it } from 'vitest';
import {
  createGame,
  HOSPITAL,
  spotKey,
  step,
  walkView,
  type Action,
  type GameState,
  type WalkView,
} from '../../src/sim/index.ts';
import { LARGE_FURNITURE } from '../../src/sim/plan-parts.ts';
import { artFor, standingOn } from '../../src/ui/crawl/art.ts';
import { furnitureView } from '../../src/ui/crawl/furnitureArt.ts';
import { NO_MEMORY, rememberAction, rememberStart, type Memory } from '../../src/ui/memory.ts';
import { openedSpots, visitTo } from '../../src/ui/visits.ts';

const placeOf = (state: GameState) => state.contestants[state.playerId]?.location?.place as string;
const viewOf = (state: GameState) => walkView(state) as WalkView;
const spotsOf = (memory: Memory, state: GameState) => openedSpots(visitTo(memory.visits, placeOf(state)), viewOf(state).things);

const start = () => createGame(1, { scenario: 'hospital-records' });

/** Somebody else opens these things, unseen by anyone who isn't there. */
function openedByOthers(state: GameState, opened: readonly number[]): GameState {
  const place = placeOf(state);
  return { ...state, traces: { ...state.traces, [place]: { since: state.time, opened, searched: [] } } as unknown as GameState['traces'] };
}

function act(state: GameState, memory: Memory, action: Action): [GameState, Memory] {
  const result = step(state, action);
  if (!result.ok) throw new Error(result.reason);
  return [result.state, rememberAction(memory, state, action, result)];
}

describe('furniture that has been searched', () => {
  it.each(Object.entries(LARGE_FURNITURE).filter(([, thing]) => thing))('%s looks different once opened', (kind) => {
    const { picture, opened } = furnitureView(kind);
    expect(opened.sizes[0]?.pixels).not.toEqual(picture.sizes[0]?.pixels);
    // From across a room only a smaller version is drawn.
    expect(opened.sizes[2]?.pixels).not.toEqual(picture.sizes[2]?.pixels);
  });

  it('is drawn opened where it stands, and nothing else is', () => {
    const art = artFor(HOSPITAL, 'hospital');
    const piece = art.furniture[0]?.[0];
    if (!piece) throw new Error('Nothing stands there');
    expect(standingOn(art, 0, new Set())[0]).toBe(piece.closed);
    const drawn = standingOn(art, 0, new Set([piece.spot]));
    expect(drawn[0]).toBe(piece.opened);
    expect(drawn[1]).toBe(art.furniture[0]?.[1]?.closed);
  });

  it('is so in the room the player is in, whoever opened it', () => {
    const state = start();
    const [thing] = viewOf(state).things;
    if (!thing) throw new Error('Nothing to search');
    const others = openedByOthers(state, [thing.id]);
    expect(spotsOf(NO_MEMORY, others)).toEqual(new Set([spotKey(thing.at)]));
  });

  it('is still so from the next room, but not what was opened there since', () => {
    let state = start();
    let memory = rememberStart(state);
    for (let i = 0; viewOf(state).facedThing === null; i++) {
      if (i > 5) throw new Error('Nothing ahead to search');
      [state, memory] = act(state, memory, { type: 'step', way: 'forward' });
    }
    const { things, facedThing } = viewOf(state);
    const first = things.find(({ id }) => id === facedThing);
    const second = things.find(({ id }) => id !== facedThing);
    if (!first || !second) throw new Error('Too little to search');
    [state, memory] = act(state, memory, { type: 'inspect', thing: first.id });
    expect(spotsOf(memory, state)).toContain(spotKey(first.at));
    const room = state.contestants[state.playerId]?.location?.room;
    for (let i = 0; state.contestants[state.playerId]?.location?.room === room; i++) {
      if (i > 5) throw new Error('Never got out of the room');
      [state, memory] = act(state, memory, { type: 'step', way: 'back' });
    }
    state = openedByOthers(state, [first.id, second.id]);
    const spots = spotsOf(memory, state);
    expect(spots).toContain(spotKey(first.at));
    expect(spots).not.toContain(spotKey(second.at));
  });
});
