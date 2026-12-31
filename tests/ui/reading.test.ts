import { describe, expect, it } from 'vitest';
import { createGame, goalsView, readingsView, trailView, type ContestantEvent, type GameState, type ReadingView } from '../../src/sim/index.ts';
import { HOSPITAL_TEXTS } from '../../src/sim/hospital-texts.ts';
import { pressOf } from '../../src/ui/clicks.ts';
import { keysFor } from '../../src/ui/controls.ts';
import type { StepScreen } from '../../src/ui/encounterMenu.ts';
import { hasGlyph, textWidth } from '../../src/ui/glyphs.ts';
import { DETAIL_ROWS, describeEntry, listEntries, pagesOf, READINGS_HEADING, rowsInView, steerGoals, type GoalMenu } from '../../src/ui/goalMenu.ts';
import { describeStep } from '../../src/ui/messages.ts';
import { headingOf, PAGE_MARGIN, PAGE_WIDTH, pageAfter, pageLines } from '../../src/ui/reading.ts';
import { LINE, TEXT_WIDTH } from '../../src/ui/style.ts';
import { SCREEN } from '../../src/ui/screen.ts';
import { NO_VISITS } from '../../src/ui/visits.ts';

const views = readingsView({
  ...createGame(1, { contestants: 1 }),
  readings: HOSPITAL_TEXTS.flatMap(({ id, rooms }) => rooms.map((room) => ({ text: id, room }))),
});
const writable = (line: string) => [...line].every(hasGlyph);

/** A state in which the first `count` texts have been read. */
const having = (state: GameState, count: number): GameState => ({
  ...state,
  readings: HOSPITAL_TEXTS.slice(0, count).map(({ id, rooms }) => ({ text: id, room: rooms[0] as ReadingView['room'] })),
});

describe('a page to read', () => {
  it('holds the whole of every text, under its heading', () => {
    for (const reading of views) {
      const lines = pageLines(reading);
      expect(lines.join(' ')).toBe(reading.text);
      for (const line of [...lines, headingOf(reading)]) {
        expect(textWidth(line), line).toBeLessThanOrEqual(PAGE_WIDTH - PAGE_MARGIN * 2);
        expect(writable(line), line).toBe(true);
      }
      expect((lines.length + 3) * LINE + 16 + 24).toBeLessThan(SCREEN.height);
    }
  });

  const search = { type: 'inspected', contestantId: 0, thing: 1, thingKind: 'drawers', found: [], wasOpened: false, discovered: [], pickedClean: false };
  const reading = views[0] as ReadingView;
  const state = createGame(1, { contestants: 1 });
  const event = (what: object) => ({ ...search, ...what }) as ContestantEvent;

  it('opens after a search that turns one up, unless someone is there', () => {
    expect(pageAfter(state, [event({ reading })], [])).toEqual({ type: 'reading', reading });
    expect(pageAfter(state, [event({})], [])).toBeNull();
    expect(pageAfter(state, [event({ reading })], [{ type: 'encounter' } as StepScreen])).toBeNull();
    expect(pageAfter({ ...state, outcome: 'time-up' }, [event({ reading })], [])).toBeNull();
  });

  it('is told of, with and without an item', () => {
    const say = (what: object) => describeStep(state, state, [event(what)], NO_VISITS);
    expect(say({ reading })).toBe('You pull out the drawers. You find something to read.');
    const axe = { kind: 'weapon', type: 'axe', owner: null };
    expect(say({ reading, found: [axe] })).toBe('You pull out the drawers. You find an axe.');
    expect(say({})).toBe('You pull out the drawers. You find nothing you can use.');
  });
});

describe('the list of what has been read', () => {
  const bare = createGame(1, { contestants: 12 });
  const promised = createGame(1, { contestants: 12, scenario: 'with-seeker' });

  it.each([0, 1, 9])('has %i of them, with and without goals', (count) => {
    for (const start of [bare, promised]) {
      const state = having(start, count);
      const entries = listEntries(state);
      // With a number or a lead among them, one more entry adds them up.
      const { parts, leads } = trailView(state);
      const summed = parts.length + leads.length > 0 ? 1 : 0;
      expect(entries).toHaveLength(listEntries(start).length + count + summed);
      expect(entries.filter(({ type }) => type === 'goal')).toHaveLength(goalsView(start).length);
      expect(readingsView(state)).toHaveLength(count);
      entries.forEach((entry, choice) => {
        const rows = rowsInView(entries, choice);
        expect(rows.some(({ index }) => index === choice)).toBe(true);
        const { title, status } = describeEntry(entry);
        if (entry.type === 'reading') expect(10 + textWidth(title) + textWidth(status)).toBeLessThan(TEXT_WIDTH);
      });
      const first = entries.findIndex(({ type }) => type === 'reading');
      if (count > 0) expect(rowsInView(entries, first).map(({ heading }) => heading)).toContain(READINGS_HEADING);
    }
  });

  it('shows every text in full on one page, however long its heading', () => {
    const state = having(bare, HOSPITAL_TEXTS.length);
    for (const entry of listEntries(state)) {
      const pages = pagesOf(entry, state);
      expect(pages).toHaveLength(1);
      expect(pages[0]?.length).toBeLessThanOrEqual(DETAIL_ROWS);
    }
    for (const reading of views) {
      const { title, status } = describeEntry({ type: 'reading', reading });
      expect(10 + textWidth(title) + textWidth(status), title).toBeLessThan(TEXT_WIDTH);
    }
  });

  it('is gone through by keys, and has its hint on the map', () => {
    const state = having(bare, 2);
    const menu: GoalMenu = { type: 'goal-list', choice: 0, page: 0, isDropping: false };
    expect(steerGoals(menu, state, { ...pressOf('Enter'), code: 'ArrowDown' }).choice).toBe(1);
    expect(keysFor(false, true).at(-1)).toEqual(['J', 'read']);
    expect(keysFor(true, true).at(-1)).toEqual(['J', 'goals']);
    expect(keysFor(false).at(-1)).toEqual(['H', 'help']);
  });
});
