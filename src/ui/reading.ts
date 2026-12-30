import { isAlive, type Contestant, type GameEvent, type GameState, type ReadingView } from '../sim/index.ts';
import { isOngoing, type StepScreen } from './encounterMenu.ts';
import { textWidth, wrapText } from './glyphs.ts';
import { playerEvents } from './messages.ts';
import { roomName } from './placeText.ts';

/** Something the player has found to read: the page it opens on, and its row in the J list. */

export interface ReadingMenu {
  type: 'reading';
  reading: ReadingView;
}

export const PAGE_WIDTH = 232;
export const PAGE_MARGIN = 14;
const PAGE_TEXT_WIDTH = PAGE_WIDTH - PAGE_MARGIN * 2;

/** The page to open after a step, unless there is someone to deal with first. */
export function pageAfter(state: GameState, events: readonly GameEvent[], screens: readonly StepScreen[]): ReadingMenu | null {
  const player = state.contestants[state.playerId] as Contestant;
  const isBusy = isOngoing(state) || screens.some(({ type }) => type === 'encounter');
  if (isBusy || state.outcome !== null || !isAlive(player)) return null;
  const [reading] = playerEvents(state, events).flatMap((event) => (event.type === 'inspected' && event.reading ? [event.reading] : []));
  return reading ? { type: 'reading', reading } : null;
}

export const headingOf = ({ source }: ReadingView): string => source.charAt(0).toUpperCase() + source.slice(1);

export const pageLines = ({ text }: ReadingView): string[] => wrapText(text, PAGE_TEXT_WIDTH);

/** Heading and room for one row. A heading too long to share it with the room stops at its comma. */
export function readingRow(reading: ReadingView, width: number): { title: string; room: string } {
  const room = roomName(reading.room);
  const heading = headingOf(reading);
  const title = textWidth(heading) + textWidth(room) < width ? heading : (heading.split(',')[0] as string);
  return { title, room };
}
