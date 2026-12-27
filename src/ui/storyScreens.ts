import type { GameState } from '../sim/index.ts';
import { PAGE_LINES, type AnnouncementLine, type AnnouncementPage } from './announcement.ts';
import { drawBox, LEFT, LINE, RIGHT, UI } from './box.ts';
import type { Clicks } from './clicks.ts';
import { drawText } from './font.ts';
import { drawFrame, drawPlate, TABLE_TOP } from './frame.ts';
import { textWidth, wrapText } from './glyphs.ts';
import { drawClickable, drawHints, WHOLE_SCREEN } from './hints.ts';
import { SCREEN, WINDOW } from './screen.ts';
import { writeEnding, type OpeningPage } from './story.ts';

type Context = CanvasRenderingContext2D;

/** Screens that take over from the game: the opening, the dawn announcement and the end. */

export interface OpeningMenu {
  type: 'opening';
  pages: readonly OpeningPage[];
  page: number;
}

export interface AnnouncementMenu {
  type: 'announcement';
  day: number;
  pages: readonly AnnouncementPage[];
  page: number;
}

export const END_CHOICES = ['Try the same island again', 'Go to a new island'] as const;

export interface EndMenu {
  type: 'end';
  /** Index into `END_CHOICES`. */
  choice: number;
}

const HINT_Y = SCREEN.height - 15;
const TEXT_WIDTH = RIGHT - LEFT;

export function drawOpening(context: Context, clicks: Clicks, { pages, page }: OpeningMenu): void {
  drawFrame(context);
  drawBox(context, 0, TABLE_TOP, SCREEN.width, SCREEN.height - TABLE_TOP);
  wrapText(pages[page]?.text ?? '', TEXT_WIDTH).forEach((line, i) => {
    drawText(context, line, LEFT, TABLE_TOP + 9 + i * LINE, UI.white);
  });
  const isLast = page === pages.length - 1;
  clicks.add(WHOLE_SCREEN, { type: 'press', key: 'Enter' });
  const hints = isLast ? 'Enter: begin' : 'Enter: go on   Esc: skip';
  drawHints(context, clicks, hints, LEFT, HINT_Y, UI.grey);
  drawPageCount(context, page, pages.length, RIGHT, HINT_Y);
}

function drawPageCount(context: Context, page: number, pages: number, right: number, y: number): void {
  if (pages < 2) return;
  const text = `${page + 1}/${pages}`;
  drawText(context, text, right - textWidth(text), y, UI.grey);
}

const SPEAKER = [
  '.....#.....#..',
  '....##..#...#.',
  '...###...#...#',
  '######...#...#',
  '######...#...#',
  '######...#...#',
  '...###...#...#',
  '....##..#...#.',
  '.....#.....#..',
];

const TONES: Readonly<Record<AnnouncementLine['tone'], string>> = {
  speech: UI.white,
  name: UI.grey,
  zone: UI.red,
};

/** Rows of the announcement, down the screen. */
const HEADING_Y = 16;
const RULE_Y = 29;
const BODY_Y = 37;
const FOOTER_Y = SCREEN.height - 22;
/** Width that announcement text can take up. */
export const ANNOUNCEMENT_WIDTH = WINDOW.width - 16;

export function drawAnnouncement(context: Context, clicks: Clicks, { day, pages, page }: AnnouncementMenu): void {
  drawPlate(context);
  const left = WINDOW.left + 8;
  const right = left + ANNOUNCEMENT_WIDTH;
  context.fillStyle = UI.amber;
  SPEAKER.forEach((row, down) => {
    [...row].forEach((dot, across) => {
      if (dot === '#') context.fillRect(left + across, HEADING_Y - 1 + down, 1, 1);
    });
  });
  drawText(context, 'Announcement', left + 22, HEADING_Y, UI.amber);
  const when = `Day ${day}  06:00`;
  drawText(context, when, right - textWidth(when), HEADING_Y, UI.amber);
  context.fillRect(left, RULE_Y, ANNOUNCEMENT_WIDTH, 1);

  (pages[page] ?? []).slice(0, PAGE_LINES).forEach(({ text, beside, tone }, i) => {
    const y = BODY_Y + i * LINE;
    drawText(context, text, left, y, TONES[tone]);
    if (beside) drawText(context, beside, left + ANNOUNCEMENT_WIDTH / 2, y, TONES[tone]);
  });
  const next = page === pages.length - 1 ? 'Enter: close' : 'Enter: go on';
  clicks.add(WHOLE_SCREEN, { type: 'press', key: 'Enter' });
  drawHints(context, clicks, `${next}   M: map`, left, FOOTER_Y, UI.grey);
  drawPageCount(context, page, pages.length, right, FOOTER_Y);
}

const SHADE = { dead: 'rgba(0, 0, 0, 0.7)', alive: 'rgba(0, 0, 0, 0.3)' } as const;

/** The end of a run, over what the player last saw. */
export function drawEnd(context: Context, clicks: Clicks, state: GameState, { choice }: EndMenu): void {
  const ending = writeEnding(state);
  if (!ending) return;
  drawFrame(context);
  context.fillStyle = state.outcome === 'died' ? SHADE.dead : SHADE.alive;
  context.fillRect(WINDOW.left, WINDOW.top, WINDOW.width, WINDOW.height);
  const middle = WINDOW.top + WINDOW.height / 2;
  context.fillStyle = UI.black;
  context.fillRect(WINDOW.left, middle - 12, WINDOW.width, 24);
  const titleLeft = Math.round((SCREEN.width - textWidth(ending.title)) / 2);
  drawText(context, ending.title, titleLeft, middle - 4, UI.white);

  drawBox(context, 0, TABLE_TOP, SCREEN.width, SCREEN.height - TABLE_TOP);
  wrapText(ending.text, TEXT_WIDTH).forEach((line, i) => {
    drawText(context, line, LEFT, TABLE_TOP + 8 + i * LINE, UI.white);
  });
  const y = TABLE_TOP + 35;
  const x = drawText(context, 'You lasted ', LEFT, y, UI.grey);
  drawText(context, ending.survived, x, y, UI.white);
  const island = `Island ${state.seed}`;
  drawText(context, island, RIGHT - textWidth(island), y, UI.grey);
  drawChoices(context, clicks, END_CHOICES, choice, y + LINE + 7);
}

/** One choice to a line, with an arrow at the current one. */
export function drawChoices(
  context: Context,
  clicks: Clicks,
  labels: readonly string[],
  choice: number,
  y: number,
): void {
  labels.forEach((label, i) => {
    const row = y + i * LINE;
    const isChosen = i === choice;
    if (isChosen) drawText(context, '>', LEFT, row, UI.amber);
    drawClickable(context, clicks, label, LEFT + 10, row, isChosen ? UI.white : UI.grey, { type: 'choose', choice: i });
  });
}
