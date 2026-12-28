import { describe, expect, it } from 'vitest';
import { createGame, goalsView, playReplay, step, type GameState, type GoalEndingKind, type GoalView } from '../../src/sim/index.ts';
import { GOAL_TEXTS } from '../../src/sim/dialogue/goals.ts';
import { writeStep } from '../../src/ui/encounterMenu.ts';
import { hasGlyph, textWidth } from '../../src/ui/glyphs.ts';
import { describeGoal, DETAIL_ROWS, listGoals, STATUS, steerGoals, type GoalMenu } from '../../src/ui/goalMenu.ts';
import { pressOf } from '../../src/ui/clicks.ts';
import { Recorder } from '../../src/ui/recorder.ts';
import { Session } from '../../src/ui/session.ts';
import { TEXT_WIDTH } from '../../src/ui/style.ts';
import { NO_VISITS } from '../../src/ui/visits.ts';

const start = createGame(1, { contestants: 12, scenario: 'with-seeker' });
const [goal] = goalsView(start) as [GoalView];
const fill = (text: string) => text.replace(/\{looks\}/g, 'woman of about 40').replace(/\{when\}/g, 'the day before yesterday').replace(/\{\w+\}/g, 'Marguerite');

describe('goals', () => {
  it('fit, however much there is to tell', () => {
    const known = Array.from({ length: 5 }, () => Object.values(GOAL_TEXTS)).flat().map((text) => ({ time: 5000, text: fill(text) }));
    const told = [GOAL_TEXTS.told, GOAL_TEXTS['last-seen'], GOAL_TEXTS.waits].map(fill);
    const ending = { how: 'dropped' as GoalEndingKind, time: 9000, text: fill(GOAL_TEXTS['asker-died']) };
    const pages = describeGoal({ ...goal, told, known, ending, status: 'failed' });
    expect(pages.length).toBeGreaterThan(2);
    for (const page of pages) {
      expect(page.length).toBeLessThanOrEqual(DETAIL_ROWS);
      for (const { text } of page) {
        expect(textWidth(text)).toBeLessThanOrEqual(TEXT_WIDTH);
        expect([...text].every(hasGlyph), text).toBe(true);
      }
    }
    for (const { label } of Object.values(STATUS)) {
      expect(10 + textWidth(fill(GOAL_TEXTS.title)) + textWidth(label)).toBeLessThan(TEXT_WIDTH);
    }
  });

  it('are listed with the open ones first, and can be gone through by keys', () => {
    const [first] = start.goals;
    if (!first) throw new Error('No goal');
    const ended = { status: 'dropped', how: 'dropped', time: start.time, reaction: null } as const;
    const goals = [first, { ...first, id: 1, ending: ended }, { ...first, id: 2 }];
    const state: GameState = { ...start, goals };
    expect(listGoals(state).map(({ id }) => id)).toEqual([2, 0, 1]);
    let menu: GoalMenu = { type: 'goal-list', choice: 0, page: 0, isDropping: false };
    const seen = goals.map(() => {
      menu = steerGoals(menu, state, { ...pressOf('Enter'), code: 'ArrowDown' });
      return menu.choice;
    });
    expect(seen).toEqual([1, 2, 0]);
    expect(steerGoals(menu, state, pressOf('Right')).page).toBeLessThan(describeGoal(goal).length);
  });

  it('can be given up, which is told and plays back exactly', () => {
    const session = new Session({ commit: 'a'.repeat(40), isDirty: false }, 1, { contestants: 12, scenario: 'with-seeker' }, new Recorder(null, null), '00000001-0000');
    const before = session.state;
    const action = { type: 'drop-goal', goalId: goal.id } as const;
    const result = session.act(action);
    if (!result.ok) throw new Error(result.reason);
    const { screens } = writeStep(before, action, result.state, result.events, NO_VISITS);
    expect(screens).toMatchObject([{ type: 'news', title: 'Your goals' }]);
    expect(listGoals(result.state)[0]?.status).toBe('dropped');
    expect(playReplay(session.replay).divergence).toBeNull();
  });

  it('are told about when they are taken on, in a conversation', () => {
    let state = createGame(1, { contestants: 12, scenario: 'meet-seeker' });
    let text = '';
    for (const action of [{ type: 'talk' }, ...['just-talk', 'ask-goal', 'offer-help', 'take-favour'].map((line) => ({ type: 'say', line }) as const)] as const) {
      const result = step(state, action);
      if (!result.ok) throw new Error(result.reason);
      const { screens } = writeStep(state, action, result.state, result.events, NO_VISITS);
      text = screens.flatMap((screen) => (screen.type === 'encounter' ? screen.pages.flatMap(({ lines }) => lines.map((line) => line.text)) : [])).join(' ');
      state = result.state;
    }
    expect(text).toMatch(/asked you to find .*Press J to read it again\./);
  });
});
