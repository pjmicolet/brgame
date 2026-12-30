import { describe, expect, it } from 'vitest';
import { createGame, encounterView, fightChoices, step, type EncounterAction, type GameState, type ScenarioId } from '../../src/sim/index.ts';
import type { KeyPress } from '../../src/ui/clicks.ts';
import { answerEncounter, entriesOf, isCrowd, isDeciding, isOngoing, isUnanswered, reopen, UNANSWERED_HINTS, writeStep, type EncounterMenu } from '../../src/ui/encounterMenu.ts';
import { textWidth } from '../../src/ui/glyphs.ts';
import { describeRejection } from '../../src/ui/messages.ts';
import { QUESTION_MS } from '../../src/ui/question.ts';
import { TEXT_WIDTH } from '../../src/ui/style.ts';
import { NO_VISITS } from '../../src/ui/visits.ts';

const press = (code: string, repeat = false): KeyPress => ({ code, key: code, repeat, shiftKey: false });
const hasOffer = (state: GameState) => Boolean(encounterView(state)?.fight?.offer);

interface Turn {
  before: GameState;
  after: GameState;
  /** On the page with the choices. */
  menu: EncounterMenu;
}

/** Fight on until it is over, whatever is offered. */
function turnsOf(scenario: ScenarioId, seed: number): Turn[] {
  const turns: Turn[] = [];
  let before = createGame(seed, { scenario });
  while (isOngoing(before) && encounterView(before)?.stage === 'fight' && turns.length < 60) {
    const action = fightChoices(before).find(({ type }) => type === 'attack') as EncounterAction;
    const result = step(before, action);
    if (!result.ok) throw new Error(result.reason);
    const { state: after, events } = result;
    const last = writeStep(before, action, after, events, NO_VISITS).screens.at(-1);
    if (last?.type === 'encounter' && isOngoing(after) && encounterView(after)?.stage === 'fight') {
      turns.push({ before, after, menu: { ...last, page: last.pages.length - 1 } });
    }
    before = after;
  }
  return turns;
}

const turnsIn = (scenarios: readonly ScenarioId[]) => scenarios.flatMap((scenario) => Array.from({ length: 12 }, (_, seed) => turnsOf(scenario, seed + 1)).flat());
const single = turnsIn(['fight-unhurt', 'fight-hurt']);
const groups = turnsIn(['fight-two-each', 'fight-three-each']).filter(({ menu }) => isCrowd(menu.pages.at(-1) as (typeof menu.pages)[number]));

/** Press keys at a time in milliseconds after the choices came up, and see what is selected or done. */
function answer({ menu, after }: Turn, presses: readonly (readonly [at: number, code: string, repeat?: boolean])[]) {
  let now = menu;
  let openFrom = QUESTION_MS;
  for (const [at, code, repeat] of presses) {
    const result = answerEncounter(now, after, press(code, repeat), Math.max(0, openFrom - at));
    if (result?.type === 'act') return result.action.type;
    if (result?.type === 'menu') now = result.menu;
    if (result?.type === 'wait') openFrom = at + QUESTION_MS;
  }
  return now.choice;
}

const LATER = QUESTION_MS + 100;
const labelsOf = ({ menu, after }: Turn) => entriesOf(after, false, menu.aim).map(({ label }) => label);

describe.each([['one opponent', single], ['several opponents', groups]] as const)('an offer of peace from %s', (_, turns) => {
  const offered = turns.filter(({ after }) => hasOffer(after));
  const turn = offered[0] as Turn;

  it('selects nothing, and only then', () => {
    expect(offered.length).toBeGreaterThan(0);
    for (const one of turns) {
      expect(isDeciding(one.menu, one.after)).toBe(true);
      expect(one.menu.choice).toBe(hasOffer(one.after) ? null : 0);
      expect(isUnanswered(one.menu, one.after)).toBe(hasOffer(one.after));
      // Also when a run is taken up again.
      expect(reopen(one.after).choice).toBe(one.menu.choice);
    }
    expect(turns.some(({ before, after }) => hasOffer(before) && !hasOffer(after))).toBe(true);
  });

  it('is not answered by Enter or Space, however late', () => {
    for (const code of ['Enter', 'NumpadEnter', 'Space']) {
      expect(answer(turn, [[0, code], [LATER, code], [LATER + 200, code], [5000, code]])).toBeNull();
    }
  });

  it('is not answered by a key held since before', () => {
    for (const code of ['ArrowDown', 'ArrowUp', 'KeyS', 'Tab', 'Digit1', 'Enter']) {
      const held = Array.from({ length: 100 }, (_, i) => [i * 33, code, true] as const);
      expect(answer(turn, held)).toBeNull();
      expect(answer(turn, [...held, [3400, 'Enter']])).toBeNull();
    }
  });

  it('waits until someone tapping keys has stopped', () => {
    for (const code of ['ArrowDown', 'Tab', 'Digit1']) {
      expect(answer(turn, [[100, code], [400, code], [700, code], [1100, 'Enter'], [1300, 'Enter']])).toBeNull();
      expect(answer(turn, [[100, code], [100 + LATER, code]])).toBe(0);
    }
  });

  it('is answered with what the player selects', () => {
    expect(answer(turn, [[LATER, 'ArrowDown'], [LATER + 100, 'Enter']])).toBe('attack');
    expect(answer(turn, [[LATER, 'Tab']])).toBe(0);
    expect(answer(turn, [[LATER, 'ArrowUp']])).not.toBe(0);
    const { menu, after } = turn;
    const at = entriesOf(after, false, menu.aim).findIndex(({ use }) => typeof use === 'object' && use.type === 'accept-truce');
    expect(answerEncounter({ ...menu, choice: at }, after, press('Enter'), 0)).toEqual({ type: 'act', action: { type: 'accept-truce' } });
  });

  it('is open again after a look at the weapons', () => {
    const armed = offered.find((one) => labelsOf(one).includes('Change weapon'));
    // Not everyone has a second weapon.
    if (!armed) return;
    const menu = { ...armed.menu, choice: 0, isArming: true };
    const closed = answerEncounter(menu, armed.after, press('Escape'), 0);
    expect(closed).toMatchObject({ type: 'menu', menu: { choice: null, isArming: false } });
  });

  it('leaves other turns as they were', () => {
    const usual = turns.find(({ after }) => !hasOffer(after)) as Turn;
    expect(answer(usual, [[LATER, 'Enter']])).toBe('attack');
    expect(answer(usual, [[0, 'ArrowDown']])).not.toBe(0);
    expect(answer(usual, [[LATER, 'Enter', true]])).toBe(0);
  });
});

it('turns to someone else without selecting anything', () => {
  const turn = groups.find(({ after }) => hasOffer(after)) as Turn;
  const turned = answerEncounter(turn.menu, turn.after, press('ArrowRight'), 0);
  expect(turned).toMatchObject({ type: 'menu', menu: { choice: null } });
});

it('has room for the hints', () => {
  for (const hint of Object.values(UNANSWERED_HINTS)) expect(textWidth(hint)).toBeLessThanOrEqual(TEXT_WIDTH);
});

it('says how to get out of a room without a way outside', () => {
  expect(describeRejection('no-way-out')).toBe('You cannot get outside from here. Go back through the building.');
});
