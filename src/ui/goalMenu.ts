import { goalsView, type GameState, type GoalStatus, type GoalView } from '../sim/index.ts';
import type { KeyPress } from './clicks.ts';
import { directionOf } from './controls.ts';
import { wrapText } from './glyphs.ts';
import { describeHunter, listHunters, type Hunter, type HunterLine } from './hunters.ts';
import { TEXT_WIDTH, UI } from './style.ts';
import { formatDayAndTime } from './text.ts';

/** What the player has taken on for others, and who is looking for them: a list, and everything they know about one of them. */
export interface GoalMenu {
  type: 'goal-list';
  /** Index into `listEntries`. */
  choice: number;
  /** Of what is known about it. */
  page: number;
  /** Asking whether to give it up. */
  isDropping: boolean;
}

/** Rows of the list that show at once, headings included, and lines about the chosen one. */
export const GOAL_ROWS = 4;
export const DETAIL_ROWS = 11;

/** Open ones first, and the latest first among those and the rest. */
export function listGoals(state: GameState): GoalView[] {
  const latest = [...goalsView(state)].reverse();
  const isOpen = ({ status }: GoalView) => status === 'open';
  return [...latest.filter(isOpen), ...latest.filter((goal) => !isOpen(goal))];
}

export type GoalEntry = { type: 'goal'; goal: GoalView } | { type: 'hunter'; hunter: Hunter };

/** Everything there is to choose from: the goals, and then those who are looking for the player. */
export const listEntries = (state: GameState): GoalEntry[] => [
  ...listGoals(state).map((goal) => ({ type: 'goal', goal }) as const),
  ...listHunters(state).map((hunter) => ({ type: 'hunter', hunter }) as const),
];

export const HUNTERS_HEADING = 'Looking for you';

/** The part of the list to show. `index` is into `entries`, and null for a heading. */
export function rowsInView(entries: readonly GoalEntry[], choice: number): { entry: GoalEntry | null; index: number | null }[] {
  const rows = entries.flatMap((entry, index) => {
    const isFirst = entry.type === 'hunter' && entries[index - 1]?.type !== 'hunter';
    return [...(isFirst ? [{ entry: null, index: null }] : []), { entry, index }];
  });
  const at = rows.findIndex(({ index }) => index === choice);
  const first = Math.max(0, at - GOAL_ROWS + 1);
  return rows.slice(first, first + GOAL_ROWS);
}

/** Name and state of an entry in the list. For someone looking for the player it is when they were last seen or heard of. */
export function describeEntry(entry: GoalEntry): { title: string; status: string; colour: string } {
  if (entry.type === 'goal') {
    const { label, colour } = STATUS[entry.goal.status];
    return { title: entry.goal.title, status: label, colour };
  }
  const { title, isOver, latest } = entry.hunter;
  return { title, status: isOver ? 'Over' : formatDayAndTime(latest.time), colour: isOver ? UI.grey : UI.amber };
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
  const lines = [
    ...(ending ? write(`${formatDayAndTime(ending.time)}: ${ending.text}`, STATUS[status].colour) : []),
    ...told.flatMap((text) => write(text, UI.white)),
    ...[...known].reverse().flatMap(({ time, text }) => write(`${formatDayAndTime(time)}: ${text}`, UI.blue)),
  ];
  return paginate(lines);
}

const write = (text: string, colour: string): GoalLine[] => wrapText(text, TEXT_WIDTH).map((line) => ({ text: line, colour }));

const paginate = (lines: readonly GoalLine[]): GoalLine[][] =>
  Array.from({ length: Math.ceil(lines.length / DETAIL_ROWS) }, (_, i) => lines.slice(i * DETAIL_ROWS, (i + 1) * DETAIL_ROWS));

const HUNTER_COLOURS: Readonly<Record<HunterLine['kind'], string>> = { end: UI.green, known: UI.amber, told: UI.white, source: UI.blue };

/** Everything about an entry, in pages. */
export const pagesOf = (entry: GoalEntry, state: GameState): GoalLine[][] =>
  entry.type === 'goal' ? describeGoal(entry.goal) : paginate(describeHunter(entry.hunter, state).flatMap(({ text, kind }) => write(text, HUNTER_COLOURS[kind])));

/** The menu after a direction key. */
export function steerGoals(menu: GoalMenu, state: GameState, event: KeyPress): GoalMenu {
  const entries = listEntries(state);
  const { length } = entries;
  const entry = entries[menu.choice];
  if (!entry) return menu;
  const pages = pagesOf(entry, state).length;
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
