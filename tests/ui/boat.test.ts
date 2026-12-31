import { describe, expect, it } from 'vitest';
import { boatView, createGame, step, type BoatView, type GameState, type ScenarioId } from '../../src/sim/index.ts';
import { boatKey, boatLines, boatPick, LIVE_COLLAR_WARNING, startBoat, type BoatMenu, type BoatStep } from '../../src/ui/boat.ts';
import { pressOf } from '../../src/ui/clicks.ts';
import { textWidth } from '../../src/ui/glyphs.ts';
import { SCREEN } from '../../src/ui/screen.ts';

const at = (scenario: ScenarioId): GameState => createGame(1, { scenario, contestants: 12 });
const viewOf = (state: GameState): BoatView => boatView(state) as BoatView;
const texts = (state: GameState, menu: BoatMenu) => boatLines(state, menu).map(({ text }) => text);
const shown = (next: BoatStep): BoatMenu => {
  if (next?.type !== 'show') throw new Error('nothing shown');
  return next.menu;
};

/** The index of the row that reads so. */
const rowOf = (state: GameState, menu: BoatMenu, text: RegExp): number =>
  boatLines(state, menu).find((line) => text.test(line.text))?.option?.index ?? -1;

describe('the boat', () => {
  it('leaves alone with the collar open, and the sim takes the action', () => {
    const state = at('boat-ready');
    const menu = startBoat(viewOf(state));
    expect(texts(state, menu)).toContain('Fuel: in your bag');
    const next = boatKey(viewOf(state), menu, pressOf('Enter'));
    expect(next).toEqual({ type: 'leave', action: { type: 'leave-by-boat', with: [] } });
    const result = step(state, { type: 'leave-by-boat', with: [] });
    expect(result.ok && result.state.outcome).toBe('escaped');
  });

  it('asks first with a live collar, with No as the default', () => {
    const state = at('boat-live-collar');
    const view = viewOf(state);
    const asked = shown(boatPick(view, startBoat(view), rowOf(state, startBoat(view), /^Leave$/)));
    expect(texts(state, asked)).toEqual([...LIVE_COLLAR_WARNING, 'No', 'Yes']);
    expect(asked.choice).toBe(0);
    expect(shown(boatKey(view, asked, pressOf('Enter'))).isAsking).toBe(false);
    expect(shown(boatKey(view, asked, pressOf('Esc'))).isAsking).toBe(false);
    expect(boatKey(view, asked, pressOf('Enter'), 100)).toBeNull();
    expect(boatPick(view, asked, 1)?.type).toBe('leave');
  });

  it('takes companions who can come, and each can be left out', () => {
    const state = at('boat-group');
    const view = viewOf(state);
    const menu = startBoat(view);
    expect(menu.chosen).toHaveLength(2);
    expect(texts(state, menu)).toContain('Seats: 3 of 3');
    const without = shown(boatPick(view, menu, 0));
    expect(without.chosen).toEqual(menu.chosen.slice(1));
    expect(texts(state, without)).toContain('Seats: 2 of 3');
  });

  it('says why someone stays', () => {
    const state = at('boat-group-live-collar');
    const menu = startBoat(viewOf(state));
    expect(menu.chosen).toHaveLength(1);
    expect(texts(state, menu).some((text) => text.endsWith(": won't come: live collar"))).toBe(true);
  });

  it('has no more seats than the boat', () => {
    const view: BoatView = { ...viewOf(at('boat-ready')), seats: 2, companions: [{ id: 1, canCome: true }, { id: 2, canCome: true }] };
    const menu = startBoat(view);
    expect(menu.chosen).toEqual([1]);
    expect(shown(boatPick(view, menu, 1)).chosen).toEqual([1]);
  });

  it('cannot be left in without fuel or a battery', () => {
    const state = at('boat-ready');
    const view: BoatView = { ...viewOf(state), hasFuel: false };
    // Back is all there is to choose.
    expect(boatPick(view, startBoat(view), 0)).toEqual({ type: 'close' });
    expect(boatPick(view, startBoat(view), 1)).toBeNull();
  });

  it('closes with its key, and fits the screen without speaking of a way out', () => {
    for (const scenario of ['boat-ready', 'boat-group-live-collar'] as const) {
      const state = at(scenario);
      const menu = startBoat(viewOf(state));
      expect(boatKey(viewOf(state), menu, pressOf('U'))).toEqual({ type: 'close' });
      for (const text of texts(state, menu)) {
        expect(textWidth(text)).toBeLessThanOrEqual(SCREEN.width - 24);
        expect(text).not.toMatch(/escape|island/i);
      }
    }
  });
});
