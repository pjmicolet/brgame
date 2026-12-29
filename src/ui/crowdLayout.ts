import type { Entry } from './encounterMenu.ts';
import { textWidth } from './glyphs.ts';
import { STRIP_HEIGHT, WINDOW, type Box } from './screen.ts';
import { LEFT, LINE, TEXT_LINES, TEXT_WIDTH } from './style.ts';

/** Where everything goes in a fight against two or three: the people side by side, and the choices under them. */

/** People are drawn on this many pixels, and never scaled. */
export const PERSON = 64;
/** For each opponent, with room for their words. */
export const COLUMN = 80;
/** What is known about each: who they are, their condition and what they hold. */
const PLATE_LINES = 3;
const PLATE_LINE = 10;
export const PLATE_HEIGHT = PLATE_LINES * PLATE_LINE + 2;
export const plateLine = (plate: Box, line: number): number => plate.top + 2 + line * PLATE_LINE;

export interface Stand {
  /** All of it, for the mouse. */
  column: Box;
  /** Where the person stands. */
  person: Box;
  /** Under their feet. */
  plate: Box;
}

/** From left to right. */
export function standsFor(people: number): Stand[] {
  const top = WINDOW.top + STRIP_HEIGHT;
  const bottom = WINDOW.top + WINDOW.height;
  const gap = (WINDOW.width - people * COLUMN) / (people + 1);
  return Array.from({ length: people }, (_, i) => {
    const left = WINDOW.left + Math.round(gap + i * (COLUMN + gap));
    const plate = { left, top: bottom - PLATE_HEIGHT, width: COLUMN, height: PLATE_HEIGHT };
    return {
      column: { left, top, width: COLUMN, height: bottom - top },
      person: { left: left + (COLUMN - PERSON) / 2, top: plate.top - PERSON, width: PERSON, height: PERSON },
      plate,
    };
  });
}

/** Room for the arrow in front of a choice. */
const INDENT = 10;

/** What concerns opponents, companions, and the end of the fight. */
const COLUMN_FOR: Readonly<Partial<Record<string, number>>> = { protect: 1, 'hold-back': 1, talk: 2, flee: 2, 'accept-truce': 2 };

/** How long it takes stands right after it. */
export const withCost = (entry: Entry | undefined): string => [entry?.label, entry?.cost].filter(Boolean).join(' ');

export interface PlacedChoice {
  index: number;
  x: number;
  /** Relative to the first line of the panel. */
  y: number;
  width: number;
}

/** The choices by what they are about. Weapons just fill the columns. */
function columnsOf(entries: readonly Entry[], isArming: boolean): number[][] {
  const columns: number[][] = [];
  entries.forEach(({ use }, index) => {
    const at = isArming ? Math.floor(index / TEXT_LINES) : use === 'door' ? COLUMN_FOR.flee : typeof use === 'object' ? COLUMN_FOR[use.type] : 0;
    (columns[at ?? 0] ??= []).push(index);
  });
  return columns.filter(Boolean);
}

/** The order in which the keys go through the choices: down each column, and on to the next. */
export const orderOf = (entries: readonly Entry[], isArming: boolean): number[] => columnsOf(entries, isArming).flat();

/** Up to three columns, those around the current choice if there are more. */
export function layoutCrowd(entries: readonly Entry[], isArming: boolean, choice: number | null): PlacedChoice[] {
  const columns = columnsOf(entries, isArming);
  const current = choice === null ? 0 : columns.findIndex((column) => column.includes(choice));
  const first = Math.max(0, current - 2);
  const shown = columns.slice(first, first + 3);
  const widths = shown.map((column) => INDENT + Math.max(...column.map((index) => textWidth(withCost(entries[index])))));
  const spare = TEXT_WIDTH - widths.reduce((sum, width) => sum + width, 0);
  const gap = Math.max(0, Math.min(14, Math.floor(spare / Math.max(1, shown.length - 1))));
  let x = LEFT;
  return shown.flatMap((column, i) => {
    const width = widths[i] as number;
    const left = x;
    x += width + gap;
    return column.map((index, row) => ({ index, x: left, y: row * LINE, width }));
  });
}
