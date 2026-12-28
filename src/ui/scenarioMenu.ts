import { SCENARIOS, type ScenarioId } from '../sim/index.ts';
import type { KeyPress } from './clicks.ts';
import { directionOf, letterOf } from './controls.ts';
import { SCREEN } from './screen.ts';
import { tinyWidth } from './tinyGlyphs.ts';

/** The debug menu: situations to start in. Only reached through the page address. See `seed.ts`. */

export interface ScenarioMenu {
  /** Index into `SCENARIOS`. */
  choice: number;
  /** The first one that shows. */
  first: number;
  /** The island asked for in the page address. Null for a random one each time. */
  seed: number | null;
  /** Why the last thing asked for did not work, or empty. */
  notice: string;
}

/** Scenarios that show at once. */
export const SCENARIO_ROWS = 15;

export function openScenarios(at: ScenarioId | null, seed: number | null, notice = ''): ScenarioMenu {
  const choice = Math.max(0, SCENARIOS.findIndex(({ id }) => id === at));
  return pickScenario({ choice: 0, first: 0, seed, notice }, choice);
}

/** Point at another one, keeping it on screen. */
export function pickScenario(menu: ScenarioMenu, choice: number): ScenarioMenu {
  const first = Math.max(choice - SCENARIO_ROWS + 1, Math.min(choice, menu.first));
  return { ...menu, choice, first };
}

/** The menu after a key that only changes the menu itself. */
export function steerScenarios(menu: ScenarioMenu, event: KeyPress): ScenarioMenu {
  const { length } = SCENARIOS;
  const last = length - 1;
  const { choice } = menu;
  const turnPage = (by: number) => pickScenario(menu, Math.min(last, Math.max(0, choice + by * SCENARIO_ROWS)));
  if (event.code === 'Tab') return choice === last ? pickScenario(menu, 0) : turnPage(1);
  switch (directionOf(event.code)) {
    case 'north':
      return pickScenario(menu, (choice + last) % length);
    case 'south':
      return pickScenario(menu, (choice + 1) % length);
    case 'west':
      return turnPage(-1);
    case 'east':
      return turnPage(1);
  }
  return letterOf(event) === 'I' ? { ...menu, seed: null } : menu;
}

export const SCENARIO_HINTS = 'Up, down: choose   Enter: start   Tab: more';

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
