import { SCENARIOS, type ScenarioId } from '../sim/index.ts';
import type { KeyPress } from './clicks.ts';
import { directionOf, letterOf } from './controls.ts';
import { CATEGORIES, CATEGORY_OF, GROUPS, scenariosIn, type CategoryId } from './scenarioCategories.ts';
import { SCREEN } from './screen.ts';
import { tinyWidth } from './tinyGlyphs.ts';

/** The debug menu: situations to start in. Only reached through the page address. See `seed.ts`. */

export interface ScenarioMenu {
  /** The category that is open. Null while choosing one. */
  opened: CategoryId | null;
  /** Index into `CATEGORIES`, or into the scenarios of the open one. */
  choice: number;
  /** The island asked for in the page address. Null for a random one each time. */
  seed: number | null;
  /** Why the last thing asked for did not work, or empty. */
  notice: string;
}

/** Rows that fit on the page. No list is longer. */
export const SCENARIO_ROWS = 15;

/** At the category of the scenario `at`, or at the categories if it is null. */
export function openScenarios(at: ScenarioId | null, seed: number | null, notice = ''): ScenarioMenu {
  if (at === null) return { opened: null, choice: 0, seed, notice };
  const opened = CATEGORY_OF[at];
  const choice = Math.max(0, scenariosIn(opened).findIndex(({ id }) => id === at));
  return { opened, choice, seed, notice };
}

const lengthOf = ({ opened }: ScenarioMenu): number => (opened ? scenariosIn(opened) : CATEGORIES).length;

/** The scenario pointed at. Null among the categories. */
export const chosenScenario = ({ opened, choice }: ScenarioMenu): ScenarioId | null =>
  (opened && scenariosIn(opened)[choice]?.id) || null;

/** Into the category pointed at. */
export function openCategory(menu: ScenarioMenu): ScenarioMenu {
  const category = menu.opened ? undefined : CATEGORIES[menu.choice];
  return category ? { ...menu, opened: category.id, choice: 0 } : menu;
}

export function pickScenario(menu: ScenarioMenu, choice: number): ScenarioMenu {
  return choice < lengthOf(menu) ? { ...menu, choice } : menu;
}

/** The menu after a key that only changes the menu itself. */
export function steerScenarios(menu: ScenarioMenu, event: KeyPress): ScenarioMenu {
  const length = lengthOf(menu);
  const { opened, choice } = menu;
  if (opened && (event.code === 'Escape' || event.code === 'Backspace')) {
    return { ...menu, opened: null, choice: CATEGORIES.findIndex(({ id }) => id === opened) };
  }
  switch (directionOf(event.code)) {
    case 'north':
      return pickScenario(menu, (choice + length - 1) % length);
    case 'south':
      return pickScenario(menu, (choice + 1) % length);
  }
  return letterOf(event) === 'I' ? { ...menu, seed: null } : menu;
}

export const CATEGORY_HINTS = 'Up, down: choose   Enter: open';
export const SCENARIO_HINTS = 'Up, down: choose   Enter: start   Esc: back';

export type MenuRow =
  | { heading: string }
  /** `choice` is its index in the list, and `count` is given for categories. */
  | { label: string; choice: number; count: number | null };

/** What is listed, from top to bottom. */
export function menuRows({ opened }: ScenarioMenu): MenuRow[] {
  if (opened) return scenariosIn(opened).map(({ label }, choice) => ({ label, choice, count: null }));
  return CATEGORIES.flatMap(({ id, group, label }, choice) => {
    const row = { label, choice, count: scenariosIn(id).length };
    return CATEGORIES[choice - 1]?.group === group ? [row] : [{ heading: GROUPS[group] }, row];
  });
}

export const menuTitle = ({ opened }: ScenarioMenu): string =>
  CATEGORIES.find(({ id }) => id === opened)?.label ?? 'Start in a situation';

// While in a scenario

/** What the keys do that only work in a scenario. */
export const SCENARIO_KEYS = { L: 'list', O: 'again', I: 'new island' } as const;
export type ScenarioKey = keyof typeof SCENARIO_KEYS;
export const isScenarioKey = (key: string): key is ScenarioKey => Object.hasOwn(SCENARIO_KEYS, key);

export interface ScenarioTag {
  id: ScenarioId;
  seed: number;
}

/** The line along the bottom edge of the frame. */
export const TAG = { left: 4, top: SCREEN.height - 6, height: 6 } as const;
const KEY_GAP = 6;

/** Which scenario this is and what the keys are, as [text, key, x]. */
export function layoutTag({ id, seed }: ScenarioTag): { name: string; keys: { text: string; key: ScenarioKey; x: number }[] } {
  const label = SCENARIOS.find((one) => one.id === id)?.label ?? id;
  let x = SCREEN.width - TAG.left;
  const keys = (Object.keys(SCENARIO_KEYS) as ScenarioKey[]).reverse().map((key) => {
    const text = `${key}:${SCENARIO_KEYS[key]}`;
    x -= tinyWidth(text);
    const place = { text, key, x };
    x -= KEY_GAP;
    return place;
  });
  return { name: `${label}  ${seed}`, keys };
}
