import { describe, expect, it } from 'vitest';
import { createGame, step, type Action, type Contestant, type GameState, type ScenarioId } from '../../src/sim/index.ts';
import { companionsOf } from '../../src/sim/groups.ts';
import { bagEntries, KEY_LABEL, plainItems } from '../../src/ui/bag.ts';
import { Clicks, pressOf } from '../../src/ui/clicks.ts';
import {
  collarAgain,
  collarChoices,
  collarKey,
  digitAreas,
  KEYPAD_HINTS,
  keypadWords,
  LAST_TRY,
  startCollar,
  turnDigit,
  WHOSE_HINTS,
  WRONG_CODE,
  type CollarMenu,
  type Keypad,
} from '../../src/ui/collar.ts';
import { writeStep } from '../../src/ui/encounterMenu.ts';
import { textWidth } from '../../src/ui/glyphs.ts';
import { SCREEN } from '../../src/ui/screen.ts';
import { NO_VISITS } from '../../src/ui/visits.ts';

const at = (scenario: ScenarioId): GameState => createGame(1, { scenario, contestants: 12 });

function companionOf(state: GameState): Contestant {
  const [companion] = companionsOf(state, state.playerId);
  if (!companion) throw new Error('no companion');
  return companion;
}

function codeOn(state: GameState, choice = 0): Keypad {
  const start = startCollar(state);
  if (start.stage !== 'whose') return start;
  const next = collarKey(state, { ...start, choice }, pressOf('Enter'));
  if (next?.type !== 'show' || next.menu.stage !== 'code') throw new Error('no keypad');
  return next.menu;
}

const ARROWS: Readonly<Record<string, string>> = { Up: 'W', Down: 'S' };

/** Press keys one after another on the keypad. */
function press(state: GameState, menu: CollarMenu, ...keys: string[]): Keypad {
  for (const key of keys) {
    const result = collarKey(state, menu, pressOf(ARROWS[key] ?? key));
    if (result?.type === 'show') menu = result.menu;
  }
  return menu as Keypad;
}

function act(state: GameState, action: Action) {
  const result = step(state, action);
  if (!result.ok) throw new Error(result.reason);
  return result;
}

describe('the key in the bag', () => {
  it('is an entry to choose, and not listed as well', () => {
    const state = at('collar-whole-code');
    expect(bagEntries(state)).toContainEqual({ action: null, label: KEY_LABEL, isUsable: true });
    expect(plainItems(state.contestants[state.playerId]!).map(({ type }) => type)).not.toContain('collar-tool');
  });
});

describe('whose collar', () => {
  it('lists the companions by name', () => {
    const state = at('collar-whole-code');
    expect(startCollar(state).stage).toBe('whose');
    expect(collarChoices(state).map(({ label }) => label)).toEqual(['Your own', companionOf(state).name.given]);
  });

  it('says why a collar cannot be tried, and then goes straight to the keypad', () => {
    const state = at('collar-whole-code');
    const { id, name } = companionOf(state);
    const contestants = state.contestants.map((one) => (one.id === id ? { ...one, position: { x: 0, y: 0 } } : one));
    const far = { ...state, contestants };
    expect(collarChoices(far)[1]).toMatchObject({ label: `${name.given}: too far away`, canTry: false });
    expect(startCollar(far)).toMatchObject({ stage: 'code', wearer: state.playerId });
  });

  it('says that an opened collar is open', () => {
    const state = at('collar-whole-code');
    const opened = act(state, { type: 'open-collar', wearer: state.playerId, code: '1193' }).state;
    expect(collarChoices(opened)[0]).toMatchObject({ label: 'Your own: open', canTry: false });
  });
});

describe('the keypad', () => {
  const state = at('collar-one-missing');

  it('has what was read filled in, at the missing digit, and sends nothing with a gap', () => {
    const menu = codeOn(state);
    expect(menu.digits).toEqual([1, null, 9, 3]);
    expect(menu.cursor).toBe(1);
    expect(collarKey(state, menu, pressOf('Enter'))).toBeNull();
    expect(collarKey(state, press(state, menu, '4'), pressOf('Enter'))).toEqual({
      type: 'try',
      action: { type: 'open-collar', wearer: state.playerId, code: '1493' },
    });
  });

  it('turns from 9 to 0 and back', () => {
    const menu = codeOn(state);
    expect(press(state, menu, '9', 'Left', 'Up').digits).toEqual([1, 0, 9, 3]);
    expect(press(state, menu, 'Up').digits[1]).toBe(0);
    expect(press(state, menu, 'Up', 'Down').digits[1]).toBe(9);
  });

  it('turns the digit whose arrow is clicked', () => {
    const clicks = new Clicks();
    for (const { box, click } of digitAreas(50)) clicks.add(box, click);
    // Just above and below the second cell.
    const [, cell] = digitAreas(50).filter(({ click }) => click.type === 'choose');
    const { left, top, height } = cell!.box;
    expect(clicks.at({ x: left, y: top - 1 })).toEqual({ type: 'turn-digit', digit: 1, by: 1 });
    expect(clicks.at({ x: left, y: top + height })).toEqual({ type: 'turn-digit', digit: 1, by: -1 });
    expect(turnDigit(codeOn(state), 3, 1)).toMatchObject({ menu: { cursor: 3, digits: [1, null, 9, 4] } });
    expect(turnDigit(codeOn(state), 1, -1)).toMatchObject({ menu: { cursor: 1, digits: [1, 9, 9, 3] } });
  });

  it('ignores Enter while it has only just come up', () => {
    const menu = press(state, codeOn(state), '4');
    expect(collarKey(state, menu, pressOf('Enter'), 100)).toBeNull();
  });

  it('comes back with what was entered after a wrong code', () => {
    const action = { type: 'open-collar', wearer: state.playerId, code: '1493' } as const;
    const result = act(state, action);
    const again = collarAgain(result.state, action, result.events)!;
    expect(again).toMatchObject({ digits: [1, 4, 9, 3], cursor: 1, isWarned: true });
    expect(keypadWords(result.state, again)).toMatchObject({ warning: WRONG_CODE, cost: 'Tries left: 2   A try takes 10 min', lastTry: [] });
  });

  it('warns before the last try', () => {
    const last = at('collar-last-try');
    expect(keypadWords(last, codeOn(last)).lastTry).toEqual(LAST_TRY);
  });

  it('fits the screen', () => {
    for (const text of [...KEYPAD_HINTS, ...LAST_TRY, WRONG_CODE, WHOSE_HINTS, KEY_LABEL]) {
      expect(textWidth(text) + 32).toBeLessThanOrEqual(SCREEN.width);
    }
  });
});

describe('a companion whose collar goes off', () => {
  it('is told with the cause first', () => {
    let state = at('collar-whole-code');
    const { id, name } = companionOf(state);
    const action = { type: 'open-collar', wearer: id, code: '0000' } as const;
    state = act(act(state, action).state, action).state;
    const last = act(state, action);
    const { screens, message } = writeStep(state, action, last.state, last.events, NO_VISITS);
    const news = screens.find((screen) => screen.type === 'news');
    expect(news?.lines.join(' ')).toBe(`Wrong code. The collar goes off. ${name.given} is dead.`);
    expect(message ?? '').not.toContain('goes off');
  });
});
