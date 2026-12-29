import { describe, expect, it } from 'vitest';
import { createGame, encounterView, SCENARIOS, visibleScene } from '../../src/sim/index.ts';
import { isDeciding, openScene, PAGE_LINES } from '../../src/ui/encounterMenu.ts';
import { hasGlyph, textWidth } from '../../src/ui/glyphs.ts';
import { rememberStart } from '../../src/ui/memory.ts';
import { layoutTag, openScenarios, pickScenario, SCENARIO_HINTS, SCENARIO_ROWS, steerScenarios } from '../../src/ui/scenarioMenu.ts';
import { chooseSeed, matchesAddress, readAsked, withScenario } from '../../src/ui/seed.ts';
import { TEXT_WIDTH } from '../../src/ui/style.ts';
import { hasTinyGlyph, tinyWidth } from '../../src/ui/tinyGlyphs.ts';

const press = (code: string, key = code) => ({ code, key, repeat: false, shiftKey: false });
const LONGEST_SEED = 4_294_967_295;

describe('the page address', () => {
  it('asks for a game, the menu or a scenario', () => {
    for (const search of ['', '?seed=5', '?contestants=3']) expect(readAsked(search)).toEqual({ type: 'game' });
    expect(readAsked('?debug')).toEqual({ type: 'menu', unknown: null });
    expect(readAsked('?scenario=nowhere&seed=5')).toEqual({ type: 'menu', unknown: 'nowhere' });
    expect(readAsked('?scenario=night')).toEqual({ type: 'scenario', id: 'night' });
    expect(readAsked('?debug&scenario=night')).toEqual({ type: 'scenario', id: 'night' });
  });

  it('can be written for the menu and for a scenario, keeping the number of contestants', () => {
    expect(withScenario('?debug&seed=5', 'night', 5)).toBe('?scenario=night&seed=5');
    expect(withScenario('?scenario=night&seed=5&contestants=4', null, null)).toBe('?contestants=4&debug');
    expect(withScenario('?scenario=x', null, 7)).toBe('?debug&seed=7');
    expect(chooseSeed(withScenario('', 'night', LONGEST_SEED))).toBe(LONGEST_SEED);
  });

  it('never takes a scenario for an ordinary run, or the other way round', () => {
    const game = { seed: 5, options: {} };
    const night = { seed: 5, options: { scenario: 'night' } } as const;
    expect(['', '?seed=5'].map((search) => matchesAddress(search, game))).toEqual([true, true]);
    for (const search of ['?debug', '?debug&seed=5', '?scenario=night', '?scenario=night&seed=5', '?scenario=nowhere']) {
      expect(matchesAddress(search, game), search).toBe(false);
    }
    for (const search of ['', '?seed=5', '?debug', '?scenario=before-dawn', '?scenario=nowhere']) {
      expect(matchesAddress(search, night), search).toBe(false);
    }
    expect(matchesAddress('?scenario=night&seed=5', night)).toBe(true);
    expect(matchesAddress('?scenario=night&seed=6', night)).toBe(false);
  });
});

describe('the debug menu', () => {
  it('reaches every scenario by keys, always with the current one on screen', () => {
    let menu = openScenarios(null, null);
    const seen = SCENARIOS.map(() => {
      expect(menu.choice).toBeGreaterThanOrEqual(menu.first);
      expect(menu.choice).toBeLessThan(menu.first + SCENARIO_ROWS);
      const { choice } = menu;
      menu = steerScenarios(menu, press('ArrowDown'));
      return choice;
    });
    expect(seen).toEqual(SCENARIOS.map((_, i) => i));
    expect(menu).toMatchObject({ choice: 0, first: 0 });
    expect(steerScenarios(menu, press('ArrowUp')).choice).toBe(SCENARIOS.length - 1);
    for (let i = 0; i < SCENARIOS.length; i++) menu = steerScenarios(menu, press('ArrowRight'));
    expect(menu.choice).toBe(SCENARIOS.length - 1);
    expect(steerScenarios(menu, press('Tab'))).toMatchObject({ choice: 0, first: 0 });
  });

  it('opens at the scenario it came from, and can let go of a given island', () => {
    expect(SCENARIOS[openScenarios('before-dawn', null).choice]?.id).toBe('before-dawn');
    expect(steerScenarios(pickScenario(openScenarios(null, 5), 3), press('KeyI', 'i'))).toMatchObject({ choice: 3, seed: null });
  });

  it('fits on the screen', () => {
    expect(textWidth(`${SCENARIO_HINTS}   ${SCENARIOS.length}/${SCENARIOS.length}`)).toBeLessThanOrEqual(TEXT_WIDTH);
    expect(textWidth(`Start in a situation   Island ${LONGEST_SEED}, I: random`)).toBeLessThanOrEqual(TEXT_WIDTH);
    for (const { id, label } of SCENARIOS) {
      expect([...label].every(hasGlyph), label).toBe(true);
      expect(textWidth(label)).toBeLessThanOrEqual(TEXT_WIDTH - 10);
      const { name, keys } = layoutTag({ id, seed: LONGEST_SEED });
      expect([...name, ...keys.flatMap(({ text }) => [...text])].every(hasTinyGlyph), name).toBe(true);
      expect(tinyWidth(name) + 8, name).toBeLessThan(Math.min(...keys.map(({ x }) => x)));
    }
  });
});

describe('the start of a scenario', () => {
  it.each(SCENARIOS)('shows what $id is about', { timeout: 60_000 }, ({ id }) => {
    for (const seed of [1, 2, 3]) {
      const state = createGame(seed, { contestants: 12, scenario: id });
      const menu = openScene(state, id === 'attacked-asleep');
      const view = encounterView(state);
      expect(menu !== null).toBe(view !== null);
      const scene = visibleScene(state, state.playerId);
      const { notes, visits } = rememberStart(state);
      if (scene) expect(visits[scene.place]?.rooms[scene.room]?.kind).toBe(scene.roomKind);
      else expect(notes).toEqual([]);
      if (!menu) continue;
      const isTalk = id.startsWith('talk') || id === 'warned-stranger';
      const isMeeting = id.startsWith('meet') || id.startsWith('seen-first') || id.startsWith('threat-') || id === 'killer-seen-first' || id === 'hunter-talks' || id === 'hunter-asks' || isTalk;
      expect(isDeciding(menu, state)).toBe(menu.pages.length === 1);
      for (const page of menu.pages) {
        expect(page.lines.length).toBeLessThanOrEqual(PAGE_LINES);
        expect(page.screen).toBe(isTalk || page.isReunion || page.isCallOut ? 'talk' : isMeeting ? 'sight' : 'fight');
        for (const { text } of page.lines) expect(textWidth(text)).toBeLessThanOrEqual(TEXT_WIDTH);
      }
      const text = menu.pages.flatMap(({ lines }) => lines.map((line) => line.text)).join(' ');
      expect(text.includes('in your sleep')).toBe(id === 'attacked-asleep');
      expect(text).toContain(isMeeting ? 'You see' : 'attack');
    }
  });
});
