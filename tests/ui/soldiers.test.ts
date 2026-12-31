import { describe, expect, it } from 'vitest';
import { createGame, harbourView, step, type GameState, type ScenarioId } from '../../src/sim/index.ts';
import { splitHints } from '../../src/ui/clicks.ts';
import { harbourAction, harbourHelp, harbourLines, soldierMarks } from '../../src/ui/harbour.ts';

const at = (scenario: ScenarioId): GameState => createGame(1, { scenario, contestants: 12 });
const playerOf = (state: GameState) => state.contestants[state.playerId]!;
const words = (state: GameState) => harbourLines(state, playerOf(state)).map(({ text }) => text);
const action = (state: GameState, key: string) => harbourAction(state, playerOf(state), key);

describe('the soldiers of the harbour', () => {
  it('marks every room where one is seen, before and after watching', () => {
    const state = at('harbour-watch');
    const marked = (now: GameState) => soldierMarks(now).reduce((sum, { count }) => sum + count, 0);
    expect(marked(state)).toBe(4);
    const result = step(state, action(state, 'F')!);
    if (!result.ok) throw new Error(result.reason);
    expect(marked(result.state)).toBe(4);
    expect(soldierMarks(result.state)).not.toEqual(soldierMarks(state));
    for (const { roomKind, count } of soldierMarks(result.state)) {
      expect(harbourView(result.state)!.soldiers.filter((one) => one.roomKind === roomKind)).toHaveLength(count);
    }
  });

  it('offers watching from the dunes, by a line that can be clicked', () => {
    const state = at('harbour-watch');
    expect(words(state)).toEqual(['F: watch 10 min']);
    expect(splitHints(words(state)[0]!)[0]!.key).toBe('F');
    expect(action(state, 'F')).toEqual({ type: 'watch-soldiers' });
    expect(action(state, 'K')).toBeNull();
  });

  it('tells of the alarm and of those in the room, who can be attacked', () => {
    const state = at('harbour-spotted');
    expect(words(state)).toEqual(['ALARM!', '1 soldier here', 'K: attack one']);
    expect(action(state, 'F')).toBeNull();
    expect(action(state, 'K')).toMatchObject({ type: 'attack-soldier' });
    expect(step(state, action(state, 'K')!).ok).toBe(true);
    expect(harbourHelp(state, playerOf(state)).map(([key]) => key)).toEqual(['K']);
  });

  it('attacks a hurt one first', () => {
    const state = at('harbour-spotted');
    const room = harbourView(state)!.soldiers[0]!.room;
    const from = state.harbour!.alarm!.from.map(() => room);
    const both: GameState = { ...state, harbour: { wounds: { 2: 10 }, alarm: { ...state.harbour!.alarm!, from, since: state.time } } };
    expect(words(both)).toContain('4 soldiers here');
    expect(action(both, 'K')).toEqual({ type: 'attack-soldier', soldier: 2 });
  });

  it('says nothing outside the harbour', () => {
    const state = at('harbour-outside');
    expect(words(state)).toEqual([]);
    expect(action(state, 'F')).toBeNull();
  });
});
