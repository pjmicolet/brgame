import {
  isAlive,
  trailView,
  visibleSites,
  type CodePart,
  type Contestant,
  type GameEvent,
  type GameState,
  type LargeKind,
  type ReadingView,
} from '../sim/index.ts';
import { isOngoing, type StepScreen } from './encounterMenu.ts';
import { textWidth, wrapText } from './glyphs.ts';
import { LARGE_WORDS } from './largeWords.ts';
import { playerEvents } from './messages.ts';
import { roomName } from './placeText.ts';

/** Something the player has found to read: the page it opens on, its row in the J list, and what all of it adds up to. */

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

/** How many parts there are to the code. */
const PARTS = 4;
const COUNTS = ['No', 'One', 'Two', 'Three', 'Four'] as const;

/** What the things read add up to. */
export interface Trail {
  /** In the order of the code. */
  parts: readonly CodePart[];
  /** Places read of that have not given their part. */
  leads: readonly LargeKind[];
  /** Other places the player knows of that have not given theirs. One they have never heard of is in neither. */
  others: readonly LargeKind[];
}

/** Null if nothing read adds up to anything yet. */
export function trailOf(state: GameState): Trail | null {
  const { parts, missing, leads } = trailView(state);
  const open = missing.filter((kind) => leads.includes(kind));
  if (parts.length === 0 && open.length === 0) return null;
  const known = visibleSites(state, state.playerId).map(({ kind }) => kind);
  return {
    parts: [...parts].sort((a, b) => a.position - b.position),
    leads: open,
    others: missing.filter((kind) => !open.includes(kind) && known.includes(kind)),
  };
}

export function trailRow({ parts }: Trail): { title: string; status: string } {
  return parts.length > 0 ? { title: 'Four numbers', status: `${parts.length} of ${PARTS}` } : { title: 'Other places', status: '' };
}

const named = (kinds: readonly LargeKind[]): string => `${kinds.map((kind) => LARGE_WORDS[kind].the).join(', ')}.`;

/** The numbers in their places with a gap for each that is missing, where they were found, and where else there is to go. */
export function describeTrail({ parts, leads, others }: Trail): { text: string; kind: 'code' | 'found' | 'lead' | 'other' }[] {
  const readOf = leads.length > 0 ? [{ text: `You have read of ${named(leads)}`, kind: 'lead' } as const] : [];
  // Without a number, nothing says that there are any.
  if (parts.length === 0) return readOf;
  const digits = Array.from({ length: PARTS }, (_, i) => parts.find(({ position }) => position === i + 1)?.digit ?? '_');
  const count = PARTS - parts.length;
  return [
    { text: digits.join(' '), kind: 'code' },
    { text: '', kind: 'code' },
    ...parts.map(({ digit, place }) => ({ text: `${digit} from ${LARGE_WORDS[place].the}.`, kind: 'found' }) as const),
    ...(count > 0 ? [{ text: '', kind: 'other' } as const, { text: `${COUNTS[count]} ${count === 1 ? 'number is' : 'numbers are'} still missing.`, kind: 'other' } as const] : []),
    ...readOf,
    ...(others.length > 0 ? [{ text: `You also know of ${named(others)}`, kind: 'other' } as const] : []),
  ];
}
