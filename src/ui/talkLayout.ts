import type { Entry, EncounterPage, Speech } from './encounterMenu.ts';
import { textWidth, wrapText } from './glyphs.ts';
import { STRIP_HEIGHT, WINDOW, type Box } from './screen.ts';
import { LEFT, LINE, RIGHT, TEXT_WIDTH } from './style.ts';

/** Where everything goes while the player talks to someone. The table makes way for the choices. */

/** Kept free of text, for the person now and for a large portrait later. */
export const PORTRAIT: Box = {
  left: WINDOW.left,
  top: WINDOW.top + STRIP_HEIGHT,
  width: 100,
  height: WINDOW.height - STRIP_HEIGHT,
};
/** What they say, beside them. */
export const SPEECH: Box = { ...PORTRAIT, left: PORTRAIT.left + PORTRAIT.width, width: WINDOW.width - PORTRAIT.width };
export const SPEECH_WIDTH = SPEECH.width - 8;
/** Lines that fit there, the name included. */
export const SPEECH_LINES = 9;

/** Whether there is room for how they are taking it. Their words matter more, and so does what an answer would do. */
export function hasRoomForHint(heading: string, { says, hint, notice = '' }: Speech): boolean {
  const lines = [heading, says, hint ?? '', notice].flatMap((text) => wrapText(text, SPEECH_WIDTH));
  return lines.length <= SPEECH_LINES;
}

/** Lines that fit in the panel, down to the keys. */
export const TALK_LINES = 7;
/** Room for the arrow in front of a choice. */
const INDENT = 10;
const LINE_WIDTH = TEXT_WIDTH - INDENT;
/** Between short choices that share a line. */
const APART = 6;

export interface PlacedEntry {
  /** Relative to the top of the first line in the panel. */
  y: number;
  x: number;
  width: number;
  lines: readonly string[];
}

/** What the player can say, one under the other, and then the short choices side by side. */
export function layoutTalk(news: number, entries: readonly Entry[]): { places: PlacedEntry[]; height: number } {
  let row = news;
  let x = LEFT;
  let isShared = false;
  const placed = entries.map(({ label, use }) => {
    const isSaid = typeof use === 'object' && use.type === 'say';
    if (isSaid) {
      const lines = wrapText(label, LINE_WIDTH);
      const place = { row, x: LEFT, width: TEXT_WIDTH, lines, isShort: false };
      row += lines.length;
      return place;
    }
    const width = INDENT + textWidth(label);
    if (isShared && x + width > RIGHT) {
      row++;
      x = LEFT;
    }
    isShared = true;
    const place = { row, x, width, lines: [label], isShort: true };
    x += width + APART;
    return place;
  });
  const height = row + (isShared ? 1 : 0);
  // Whatever room is left sets the parts apart.
  const gap = height < TALK_LINES ? 3 : 0;
  const hasNews = news > 0 ? gap : 0;
  const places = placed.map(({ row: at, isShort, ...place }) => ({ ...place, y: at * LINE + hasNews + (isShort ? gap : 0) }));
  return { places, height };
}

/** The choices to show. If they are too long for the panel, only those around the current one, moved up. */
export function placesInView({ places, height }: ReturnType<typeof layoutTalk>, choice: number): (PlacedEntry & { index: number })[] {
  const all = places.map((place, index) => ({ ...place, index }));
  if (height <= TALK_LINES) return all;
  const room = TALK_LINES * LINE;
  const bottomOf = ({ y, lines }: PlacedEntry) => y + lines.length * LINE;
  const current = places[choice];
  const up = current ? Math.max(0, bottomOf(current) - room) : 0;
  return all.map((place) => ({ ...place, y: place.y - up })).filter((place) => place.y >= 0 && bottomOf(place) <= room);
}

/** Whether what just happened fits in the panel together with the choices. */
export const fitsWithChoices = ({ lines }: EncounterPage, entries: readonly Entry[]): boolean =>
  layoutTalk(lines.length, entries).height <= TALK_LINES;
