import { describe, expect, it } from 'vitest';
import {
  createGame,
  encounterView,
  knownKillers,
  step,
  type Action,
  type GameState,
  type ScenarioId,
} from '../../src/sim/index.ts';
import { entriesOf, openScene, writeStep, type StepScreen } from '../../src/ui/encounterMenu.ts';
import { describeTestimony, IMPRESSIONS, listLooks } from '../../src/ui/encounterText.ts';
import { textWidth, wrapText } from '../../src/ui/glyphs.ts';
import { describeEntry, listEntries, rowsInView } from '../../src/ui/goalMenu.ts';
import { writeOpening } from '../../src/ui/story.ts';
import { TEXT_WIDTH } from '../../src/ui/style.ts';
import { NO_VISITS } from '../../src/ui/visits.ts';

const start = (scenario: ScenarioId, seed = 1): GameState => createGame(seed, { contestants: 12, scenario });

function take(before: GameState, action: Action) {
  const result = step(before, action);
  if (!result.ok) throw new Error(result.reason);
  return { after: result.state, ...writeStep(before, action, result.state, result.events, NO_VISITS) };
}

const textOf = (screens: readonly StepScreen[]): string =>
  screens
    .flatMap((screen) => (screen.type === 'encounter' ? screen.pages.flatMap(({ lines }) => lines.map(({ text }) => text)) : []))
    .join(' ');

const labels = (state: GameState): string[] => entriesOf(state, false, null).map(({ label }) => label);

const demandWeapon = (state: GameState) => take(state, { type: 'demand-weapon' });

describe('threatening', () => {
  it('names what can be demanded, and says how scared they look', () => {
    const state = start('threat-gun');
    expect(labels(state)).toContain('Demand food');
    expect(labels(state)).toContain('Demand the knife');
    const view = encounterView(state)!;
    expect(listLooks(view).map(({ text }) => text)).toContain(IMPRESSIONS[view.impression!]);
  });

  it('tells what was demanded and what came of it', () => {
    expect(textOf(demandWeapon(start('threat-gun')).screens)).toMatch(/You demand the knife\..*He runs\./);
    expect(textOf(take(start('threat-group'), { type: 'demand-food' }).screens)).toMatch(/You demand food\..*You get /);
  });

  it('shows the shots left when the bluff is called, and nothing is picked beforehand', () => {
    const { after, screens } = demandWeapon(start('threat-empty-gun'));
    expect(textOf(screens)).toContain('does not believe your gun is loaded');
    expect(labels(after)).toEqual(['Fire (empty)', 'Back down', 'Attack']);
    expect(openScene(after, false, NO_VISITS)?.choice).toBeNull();
    expect(textOf(take(after, { type: 'fire-round' }).screens)).toContain('Click. Your pistol is empty.');
  });
});

describe('the killers', () => {
  it('are pointed out after the rules, one to three of them', () => {
    for (let seed = 1; seed <= 12; seed++) {
      const state = createGame(seed, { contestants: 40 });
      const killers = knownKillers(state);
      const pages = writeOpening(state);
      const page = pages.find(({ view }) => view === 'killers');
      expect(pages.indexOf(page!)).toBe(3);
      expect(page?.killers).toEqual(killers);
      for (const { name } of killers) expect(page?.text).toContain(`${name.given} ${name.family}`);
      expect(page?.text).toMatch(killers.length === 1 ? /^One of you asked/ : /^These (two|three) asked/);
      expect(wrapText(page!.text, TEXT_WIDTH).length).toBeLessThanOrEqual(7);
    }
  });

  it('are marked in words when seen', () => {
    const state = start('killer-seen-first');
    expect(textOf([{ ...openScene(state, false, NO_VISITS)!, type: 'encounter' } as StepScreen])).toContain('One of the killers.');
    expect(listLooks(encounterView(state)!).map(({ text }) => text)).toContain('Killer');
  });

  it('are named as such by someone who saw one', () => {
    const state = start('killer-met');
    const seen = { kind: 'person', sex: 'male', apparentAge: 30, isKiller: true, position: { x: 0, y: 0 }, time: 0 };
    expect(describeTestimony(seen as never, state).quote).toContain('one of the killers');
  });

  it('can be looked up, with nothing but whether they are known to be dead', () => {
    const state = createGame(5, { contestants: 40 });
    const entries = listEntries(state);
    expect(entries.map(({ type }) => type)).toEqual(knownKillers(state).map(() => 'killer'));
    expect(rowsInView(entries, 0)[0]?.heading).toBe('The killers');
    const [first] = entries;
    expect(describeEntry(first!).status).toBe('');
    expect(textWidth(describeEntry(first!).title)).toBeLessThanOrEqual(TEXT_WIDTH - 40);
  });
});
