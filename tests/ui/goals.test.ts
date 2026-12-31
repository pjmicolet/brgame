import { describe, expect, it } from 'vitest';
import { createGame, goalsView, playReplay, step, type GameState, type GoalEndingKind, type GoalView, type LargeKind } from '../../src/sim/index.ts';
import { LARGE_PLACES } from '../../src/sim/large-places.ts';
import { GOAL_TEXTS } from '../../src/sim/dialogue/goals.ts';
import { writeStep } from '../../src/ui/encounterMenu.ts';
import { hasGlyph, textWidth } from '../../src/ui/glyphs.ts';
import { describeEntry, describeGoal, DETAIL_ROWS, listEntries, listGoals, pagesOf, rowsInView, STATUS, steerGoals, type GoalEntry, type GoalMenu } from '../../src/ui/goalMenu.ts';
import { LARGE_WORDS } from '../../src/ui/largeWords.ts';
import { pressOf } from '../../src/ui/clicks.ts';
import { walkHints } from '../../src/ui/controls.ts';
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

describe('what has been read, added up', () => {
  const kinds = Object.keys(LARGE_PLACES) as LargeKind[];
  const textOf = (kind: LargeKind, tells: 'code-part' | 'other-place', to?: LargeKind) => {
    const found = LARGE_PLACES[kind].texts.all.find((text) => text.tells === tells && (!to || (text.tells === 'other-place' && text.leadsTo.includes(to))));
    if (!found) throw new Error(`No such text in the ${kind}`);
    return { text: found.id, room: found.rooms[0]! };
  };
  const game = createGame(3, { contestants: 2 });
  const having = (readings: NonNullable<GameState['readings']>, discovered: readonly LargeKind[] = []): GameState => {
    const ids = game.sites.filter(({ kind }) => (discovered as readonly string[]).includes(kind)).map(({ id }) => id);
    return { ...game, readings, contestants: game.contestants.map((one) => ({ ...one, discovered: ids })) };
  };
  const trailEntry = (state: GameState) => listEntries(state).find((entry): entry is Extract<GoalEntry, { type: 'trail' }> => entry.type === 'trail');
  const detailsOf = (state: GameState) => {
    const entry = trailEntry(state);
    if (!entry) throw new Error('No entry');
    const pages = pagesOf(entry, state);
    expect(pages).toHaveLength(1);
    expect(pages[0]!.length).toBeLessThanOrEqual(DETAIL_ROWS);
    for (const { text } of pages[0]!) {
      expect(textWidth(text), text).toBeLessThanOrEqual(TEXT_WIDTH);
      expect([...text].every(hasGlyph), text).toBe(true);
    }
    return pages[0]!.map(({ text }) => text).join('\n');
  };

  it('is not listed with nothing learned', () => {
    expect(trailEntry(having([]))).toBeUndefined();
    expect(trailEntry(having([], kinds))).toBeUndefined();
  });

  it('puts the digits in their places, with gaps, above the texts', () => {
    const state = having([textOf('mine', 'code-part')]);
    const [digits] = detailsOf(state).split('\n');
    const cells = digits!.split(' ');
    expect(cells).toHaveLength(4);
    expect(cells.filter((cell) => cell === '_')).toHaveLength(3);
    expect(digits).toMatch(/^[0-9_ ]+$/);
    const entries = listEntries(state);
    expect(entries.map(({ type }) => type).filter((type) => type !== 'killer')).toEqual(['trail', 'reading']);
    expect(describeEntry(trailEntry(state)!)).toMatchObject({ title: 'Four numbers', status: '1 of 4' });
    expect(rowsInView(entries, entries.length - 1).map(({ heading }) => heading).filter(Boolean)).toHaveLength(1);
  });

  it('never names a place the player has not heard of', () => {
    const text = detailsOf(having([textOf('mine', 'code-part')]));
    expect(text).toContain('Three numbers are still missing.');
    for (const kind of kinds.filter((kind) => kind !== 'mine')) expect(text).not.toContain(LARGE_WORDS[kind].the);
  });

  it('names a missing place that is a lead or has been discovered', () => {
    const state = having([textOf('mine', 'code-part'), textOf('lighthouse', 'other-place', 'power-station')], ['hospital']);
    const text = detailsOf(state);
    expect(text).toContain('You have read of the power station.');
    expect(text).toContain('You also know of the hospital.');
    expect(text).not.toContain(LARGE_WORDS.lighthouse.the);
  });

  it('gives only the other places if no number was read', () => {
    const state = having([textOf('lighthouse', 'other-place', 'mine')], ['hospital']);
    expect(describeEntry(trailEntry(state)!).title).toBe('Other places');
    expect(detailsOf(state)).toBe('You have read of the mine.');
  });

  it('fits with all the parts, or all the leads', () => {
    const leads = kinds.flatMap((from) => LARGE_PLACES[from].texts.all.filter(({ tells }) => tells === 'other-place').map(({ id, rooms }) => ({ text: id, room: rooms[0]! })));
    detailsOf(having(leads, kinds));
    detailsOf(having([textOf('mine', 'code-part'), ...leads], kinds));
    // The harbour keeps no part of the code.
    const all = having([...kinds.filter((kind) => kind !== 'harbour').map((kind) => textOf(kind, 'code-part')), ...leads], kinds);
    expect(detailsOf(all)).not.toMatch(/missing|read of|know of/);
  });

  it('has its key in a large place, on a line that still fits', () => {
    for (const isLocked of [false, true]) {
      expect(walkHints(isLocked, false, true)).toMatch(/H: help$/);
      expect(walkHints(isLocked, true, false)).toMatch(/J: read$/);
      expect(walkHints(isLocked, true, true)).toMatch(/J: goals$/);
      for (const [hasRead, hasGoals] of [[false, false], [true, false], [true, true]] as const) {
        expect(textWidth(walkHints(isLocked, hasRead, hasGoals))).toBeLessThanOrEqual(TEXT_WIDTH);
      }
    }
  });
});
