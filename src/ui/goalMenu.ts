import {
  goalsView,
  knownKillers,
  readingsView,
  type GameState,
  type GoalStatus,
  type GoalView,
  type KnownKiller,
  type ReadingView,
} from '../sim/index.ts';
import type { KeyPress } from './clicks.ts';
import { directionOf } from './controls.ts';
import { wrapText } from './glyphs.ts';
import { describeHunter, listHunters, type Hunter, type HunterLine } from './hunters.ts';
import { describeTrail, readingRow, trailOf, trailRow, type Trail } from './reading.ts';
import { TEXT_WIDTH, UI } from './style.ts';
import { formatDayAndTime } from './text.ts';

/** What the player has taken on for others, who is looking for them, who the killers are, and what they have read: a list, and everything about one of them. */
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

export type GoalEntry =
  | { type: 'goal'; goal: GoalView }
  | { type: 'hunter'; hunter: Hunter }
  | { type: 'killer'; killer: KnownKiller }
  | { type: 'trail'; trail: Trail }
  | { type: 'reading'; reading: ReadingView };

/** Everything there is to choose from: the goals, those who are looking for the player, the killers, what they have read adds up to, and the texts. */
export function listEntries(state: GameState): GoalEntry[] {
  const trail = trailOf(state);
  return [
    ...listGoals(state).map((goal) => ({ type: 'goal', goal }) as const),
    ...listHunters(state).map((hunter) => ({ type: 'hunter', hunter }) as const),
    ...knownKillers(state).map((killer) => ({ type: 'killer', killer }) as const),
    ...(trail ? [{ type: 'trail', trail } as const] : []),
    ...readingsView(state).map((reading) => ({ type: 'reading', reading }) as const),
  ];
}

export const HUNTERS_HEADING = 'Looking for you';
export const KILLERS_HEADING = 'The killers';
export const READINGS_HEADING = 'Things you have read';
const HEADINGS = { goal: null, hunter: HUNTERS_HEADING, killer: KILLERS_HEADING, trail: READINGS_HEADING, reading: READINGS_HEADING } as const;

export interface GoalRow {
  entry: GoalEntry | null;
  /** Into the entries, and null for a heading. */
  index: number | null;
  heading?: string;
}

/** The part of the list to show. */
export function rowsInView(entries: readonly GoalEntry[], choice: number): GoalRow[] {
  const rows = entries.flatMap((entry, index): GoalRow[] => {
    const heading = HEADINGS[entry.type];
    const before = entries[index - 1];
    const headed = heading && heading !== (before && HEADINGS[before.type]) ? [{ entry: null, index: null, heading }] : [];
    return [...headed, { entry, index }];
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
  if (entry.type === 'killer') {
    const { name, isKnownDead } = entry.killer;
    return { title: `${name.given} ${name.family}`, status: isKnownDead ? 'Dead' : '', colour: UI.grey };
  }
  if (entry.type === 'trail') return { ...trailRow(entry.trail), colour: UI.grey };
  if (entry.type === 'reading') {
    // Room for the mark, and between the two.
    const { title, room } = readingRow(entry.reading, TEXT_WIDTH - 16);
    return { title, status: room, colour: UI.grey };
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

const TRAIL_COLOURS = { code: UI.white, found: UI.grey, lead: UI.blue, other: UI.grey } as const;

/** Everything about an entry, in pages. */
export function pagesOf(entry: GoalEntry, state: GameState): GoalLine[][] {
  switch (entry.type) {
    case 'goal':
      return describeGoal(entry.goal);
    case 'killer':
      return paginate(describeKiller(entry.killer));
    case 'trail':
      // A line with nothing on it is kept, to set the parts apart.
      return paginate(describeTrail(entry.trail).flatMap(({ text, kind }) => (text ? write(text, TRAIL_COLOURS[kind]) : [{ text, colour: TRAIL_COLOURS[kind] }])));
    case 'reading':
      return paginate(write(entry.reading.text, UI.white));
    case 'hunter':
      return paginate(describeHunter(entry.hunter, state).flatMap(({ text, kind }) => write(text, HUNTER_COLOURS[kind])));
  }
}

/** Who they are, and whether the player knows them to be dead. Never anything about where they are. */
const describeKiller = ({ sex, apparentAge, isKnownDead }: KnownKiller): GoalLine[] => [
  ...write(`${sex === 'female' ? 'Woman' : 'Man'}, about ${apparentAge}. One of the killers.`, UI.white),
  ...write(isKnownDead ? `You know that ${sex === 'female' ? 'she' : 'he'} is dead.` : `You have not learned that ${sex === 'female' ? 'she' : 'he'} is dead.`, isKnownDead ? UI.green : UI.amber),
];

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
