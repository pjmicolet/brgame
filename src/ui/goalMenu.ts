import { goalsView, type GameState, type GoalStatus, type GoalView } from '../sim/index.ts';
import type { KeyPress } from './clicks.ts';
import { directionOf } from './controls.ts';
import { wrapText } from './glyphs.ts';
import { TEXT_WIDTH, UI } from './style.ts';
import { formatDayAndTime } from './text.ts';

/** What the player has taken on for others: a list, and everything they know about one of them. */
export interface GoalMenu {
  type: 'goal-list';
  /** Index into `listGoals`. */
  choice: number;
  /** Of what is known about it. */
  page: number;
  /** Asking whether to give it up. */
  isDropping: boolean;
}

/** Goals that show at once, and lines about the chosen one. */
export const GOAL_ROWS = 4;
export const DETAIL_ROWS = 11;

/** Open ones first, and the latest first among those and the rest. */
export function listGoals(state: GameState): GoalView[] {
  const latest = [...goalsView(state)].reverse();
  const isOpen = ({ status }: GoalView) => status === 'open';
  return [...latest.filter(isOpen), ...latest.filter((goal) => !isOpen(goal))];
}

export const STATUS: Readonly<Record<GoalStatus, { label: string; colour: string }>> = {
  open: { label: 'Open', colour: UI.amber },
  fulfilled: { label: 'Done', colour: UI.green },
  failed: { label: 'Failed', colour: UI.red },
  dropped: { label: 'Given up', colour: UI.grey },
};

export interface GoalLine {
  text: string;
  colour: string;
}

/** How it ended, what the player was told, and what they found out, the latest first. In pages. */
export function describeGoal({ told, known, ending, status }: GoalView): GoalLine[][] {
  const write = (text: string, colour: string): GoalLine[] => wrapText(text, TEXT_WIDTH).map((line) => ({ text: line, colour }));
  const lines = [
    ...(ending ? write(`${formatDayAndTime(ending.time)}: ${ending.text}`, STATUS[status].colour) : []),
    ...told.flatMap((text) => write(text, UI.white)),
    ...[...known].reverse().flatMap(({ time, text }) => write(`${formatDayAndTime(time)}: ${text}`, UI.blue)),
  ];
  return Array.from({ length: Math.ceil(lines.length / DETAIL_ROWS) }, (_, i) => lines.slice(i * DETAIL_ROWS, (i + 1) * DETAIL_ROWS));
}

/** The menu after a direction key. */
export function steerGoals(menu: GoalMenu, state: GameState, event: KeyPress): GoalMenu {
  const goals = listGoals(state);
  const { length } = goals;
  const goal = goals[menu.choice];
  if (!goal) return menu;
  const pages = describeGoal(goal).length;
  switch (directionOf(event.code)) {
    case 'north':
      return { ...menu, choice: (menu.choice + length - 1) % length, page: 0 };
    case 'south':
      return { ...menu, choice: (menu.choice + 1) % length, page: 0 };
    case 'west':
      return { ...menu, page: (menu.page + pages - 1) % pages };
    case 'east':
      return { ...menu, page: (menu.page + 1) % pages };
    default:
      return menu;
  }
}
