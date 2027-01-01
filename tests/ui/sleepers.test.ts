import { describe, expect, it } from 'vitest';
import { createGame, step, type GameState } from '../../src/sim/index.ts';
import type { KeyPress } from '../../src/ui/clicks.ts';
import { describeStep } from '../../src/ui/messages.ts';
import { answerClick, answerList, BACK, QUESTION_MS } from '../../src/ui/question.ts';
import { describeLeaving, describeWaking, SLEEPER_CHOICES, sleepersQuestion } from '../../src/ui/sleepers.ts';
import { NO_VISITS } from '../../src/ui/visits.ts';

const start = (): GameState => createGame(1, { contestants: 12, scenario: 'companions-asleep' });
const LAST = SLEEPER_CHOICES.length - 1;

/** The companions, and the state with their names told or not. */
function camp(isNamed: boolean) {
  const state = start();
  const ids = state.contestants[1] && state.contestants[2] ? [1, 2] : [];
  const acquaintances = state.acquaintances.map((one) => ({ ...one, isNamed }));
  return { state: { ...state, acquaintances }, ids };
}

const press = (code: string, repeat = false): KeyPress => ({ code, key: code, repeat, shiftKey: false });

describe('the words about sleeping companions', () => {
  it('names two of them, and one', () => {
    const { state, ids } = camp(true);
    const [first, second] = ids.map((id) => state.contestants[id]!.name.given);
    expect(sleepersQuestion(state, ids)).toEqual({
      title: `${first} and ${second} are asleep.`,
      labels: ['Wake them', 'Wait an hour', 'Leave them'],
    });
    const one = sleepersQuestion(state, [ids[0]!]);
    const him = state.contestants[ids[0]!]!.sex === 'female' ? 'her' : 'him';
    expect(one.title).toBe(`${first} is asleep.`);
    expect(one.labels).toEqual([`Wake ${him}`, 'Wait an hour', `Leave ${him}`]);
    expect(describeWaking(state, ids)).toBe(`You wake ${first} and ${second}. They are up.`);
    expect(describeLeaving(state, ids)).toBe(`You leave ${first} and ${second} asleep.`);
  });

  it('does without names the player has not heard', () => {
    const { state, ids } = camp(false);
    expect(sleepersQuestion(state, [ids[0]!]).title).toMatch(/^The (man|woman) is asleep\.$/);
    expect(sleepersQuestion(state, ids).title).toMatch(/^The (two (men|women)|man and the woman|woman and the man) are asleep\.$/);
    expect(describeWaking(state, [ids[0]!])).toMatch(/^You wake the (man|woman)\. (He|She) is up\.$/);
  });

  it('tells what came of waking them, and of leaving them', () => {
    const before = start();
    for (const type of ['wake-companions', 'leave-asleep'] as const) {
      const result = step(before, { type });
      if (!result.ok) throw new Error(result.reason);
      expect(describeStep(before, result.state, result.events, NO_VISITS)).toMatch(/^You (wake .* up\.|leave .* asleep\.)$/);
    }
  });
});

describe('the question about sleeping companions', () => {
  const ask = (choice: number, code: string, waitFor = 0, repeat = false) =>
    answerList(choice, press(code, repeat), waitFor, LAST);

  it('opens on waking them, and moves down to leaving them without going round', () => {
    expect(ask(BACK, 'ArrowDown')).toEqual({ type: 'choose', choice: 1 });
    expect(ask(1, 'ArrowDown')).toEqual({ type: 'choose', choice: 2 });
    expect(ask(LAST, 'ArrowDown')).toEqual({ type: 'choose', choice: LAST });
    expect(ask(LAST, 'ArrowUp')).toEqual({ type: 'choose', choice: 1 });
  });

  it('is not answered by a held or early arrow key, and Esc goes back', () => {
    expect(ask(BACK, 'ArrowDown', 0, true)).toBeNull();
    expect(ask(BACK, 'ArrowDown', QUESTION_MS)).toEqual({ type: 'wait' });
    expect(ask(BACK, 'Enter', QUESTION_MS)).toBeNull();
    expect(answerClick(LAST, QUESTION_MS)).toBeNull();
    expect(ask(1, 'Escape', QUESTION_MS)).toEqual({ type: 'back' });
  });
});
