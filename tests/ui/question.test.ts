import { describe, expect, it } from 'vitest';
import type { Action } from '../../src/sim/index.ts';
import type { KeyPress } from '../../src/ui/clicks.ts';
import { WalkKeys } from '../../src/ui/controls.ts';
import {
  answerClick,
  answerQuestion,
  BACK,
  dangerLabels,
  GO_ON,
  QUESTION_MS,
  wasteLabels,
  type QuestionChoice,
} from '../../src/ui/question.ts';

const press = (code: string, repeat = false): KeyPress => ({ code, key: code, repeat, shiftKey: false });

/** A question on screen, with keys pressed at a time in milliseconds after it opened. */
function ask(presses: readonly (readonly [at: number, code: string, repeat?: boolean])[]) {
  let choice: QuestionChoice = BACK;
  let openFrom = QUESTION_MS;
  for (const [at, code, repeat] of presses) {
    const answer = answerQuestion(choice, press(code, repeat), Math.max(0, openFrom - at));
    if (answer?.type === 'back' || answer?.type === 'go-on') return answer.type;
    if (answer?.type === 'choose') choice = answer.choice;
    if (answer?.type === 'wait') openFrom = at + QUESTION_MS;
  }
  return choice;
}

const LATER = QUESTION_MS + 100;

describe('a question about something deadly', () => {
  it('is not answered or moved by a key held since before it opened', () => {
    const held = Array.from({ length: 100 }, (_, i) => [i * 33, 'ArrowDown', true] as const);
    expect(ask(held)).toBe(BACK);
    expect(ask([...held, [3400, 'Enter']])).toBe('back');
    expect(ask([[LATER, 'ArrowDown'], [LATER + 500, 'Enter', true]])).toBe(GO_ON);
  });

  it('ignores a quick Enter, and takes a later one as turning back', () => {
    expect(ask([[50, 'Enter']])).toBe(BACK);
    expect(ask([[50, 'Space'], [QUESTION_MS - 1, 'Enter']])).toBe(BACK);
    expect(ask([[50, 'Enter'], [LATER, 'Enter']])).toBe('back');
  });

  it('waits until someone who taps their way along has stopped', () => {
    const taps = [100, 300, 500, 700, 900].map((at) => [at, 'KeyS'] as const);
    expect(ask([...taps, [1000, 'Enter']])).toBe(BACK);
    expect(ask([...taps, [1500, 'Enter']])).toBe('back');
  });

  it('turns back on Esc at any time, whatever is selected', () => {
    expect(ask([[0, 'Escape']])).toBe('back');
    expect(ask([[LATER, 'ArrowDown'], [LATER + 100, 'Escape']])).toBe('back');
  });

  it('goes on only when that was selected on purpose', () => {
    expect(ask([[LATER, 'ArrowDown'], [LATER + 100, 'Enter']])).toBe('go-on');
    expect(ask([[LATER, 'ArrowDown'], [LATER + 100, 'ArrowUp'], [LATER + 200, 'Enter']])).toBe('back');
  });

  it('does not go round', () => {
    expect(ask([[LATER, 'ArrowUp']])).toBe(BACK);
  });

  it('takes a click on an answer, but not right after opening', () => {
    expect(answerClick(BACK, 0)).toEqual({ type: 'back' });
    expect(answerClick(GO_ON, 0)).toEqual({ type: 'go-on' });
    expect(answerClick(GO_ON, 1)).toBeNull();
  });

  it('says what each answer means', () => {
    const south: Action = { type: 'move', direction: 'south' };
    expect(dangerLabels(south, 'enters-zone')).toEqual(['Turn back', 'Walk in and die']);
    const others: Action[] = [{ type: 'rest' }, { type: 'sleep', hours: 6 }, { type: 'inspect', thing: 0 }, { type: 'flee' }];
    for (const action of others) expect(dangerLabels(action, 'stays-past-dawn')[GO_ON]).toMatch(/ and die$/);
    expect(wasteLabels({ type: 'rest' }, 'starving')).toEqual(['Do not rest', 'Rest anyway']);
    expect(wasteLabels({ type: 'sleep', hours: 8 }, 'starving-asleep')).toEqual(['Stay up', 'Sleep anyway']);
    expect(wasteLabels({ type: 'sleep', hours: 8 }, 'starve-to-death')).toEqual(['Stay up', 'Sleep and die']);
  });
});

describe('walking keys', () => {
  it('stand still after being cleared until a key goes down again', () => {
    const keys = new WalkKeys();
    keys.press('ArrowDown');
    expect(keys.next()).toBe('south');
    keys.clear();
    expect(keys.next()).toBeNull();
    keys.press('ArrowDown');
    expect(keys.next()).toBe('south');
  });
});
