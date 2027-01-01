import { CONFIG, type Contestant, type GameState } from '../sim/index.ts';
import { PAGE_LINES, type AnnouncementLine, type AnnouncementPage } from './announcement.ts';
import type { Clicks } from './clicks.ts';
import { lineUpMiddle } from './encounterPicture.ts';
import { drawText } from './font.ts';
import { drawFrame, drawGlass } from './frame.ts';
import { textWidth, wrapText } from './glyphs.ts';
import { drawLines, TEXT_TOP } from './groupTable.ts';
import { drawClickable, drawHints, WHOLE_SCREEN } from './hints.ts';
import { SAVE_HINT } from './replayFile.ts';
import { HINT_Y, PAGE, SCREEN, STRIP_HEIGHT, TEXT_PANEL, WINDOW } from './screen.ts';
import { writeEnding, type OpeningPage } from './story.ts';
import { drawStrip, drawTime } from './strip.ts';
import { LEFT, LINE, PANEL, RIGHT, TEXT_WIDTH, UI } from './style.ts';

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
  /** The player was killed with an empty gun or crossbow used as a club. */
  isClubbed?: boolean;
  /** Index into `END_CHOICES`. */
  choice: number;
}

export function drawOpening(context: Context, clicks: Clicks, { pages, page }: OpeningMenu, version: string): void {
  drawFrame(context, { picture: WINDOW, panel: TEXT_PANEL });
  drawVersion(context, version);
  drawLines(context, wrapText(pages[page]?.text ?? '', TEXT_WIDTH));
  drawNames(context, pages[page]?.killers ?? []);
  const isLast = page === pages.length - 1;
  clicks.add(WHOLE_SCREEN, { type: 'press', key: 'Enter' });
  const hints = isLast ? 'Enter: begin' : 'Enter: go on   Esc: skip';
  drawHints(context, clicks, hints, LEFT, HINT_Y, UI.grey);
  drawPageCount(context, page, pages.length, RIGHT, HINT_Y);
}

/** Which version this is, in a corner of the picture. */
export function drawVersion(context: Context, version: string): void {
  const left = WINDOW.left + 3;
  const top = WINDOW.top + 3;
  drawGlass(context, { left, top, width: textWidth(version) + 8, height: LINE + 2 });
  drawText(context, version, left + 4, top + 3, UI.white);
}

/** Under each of the killers, their name. */
function drawNames(context: Context, killers: NonNullable<OpeningPage['killers']>): void {
  killers.forEach(({ name }, i) => {
    const middle = lineUpMiddle(i, killers.length);
    const width = Math.max(textWidth(name.given), textWidth(name.family)) + 8;
    const top = WINDOW.top + WINDOW.height - 2 * LINE - 4;
    drawGlass(context, { left: middle - Math.round(width / 2), top, width, height: 2 * LINE + 3 });
    [name.given, name.family].forEach((text, row) =>
      drawText(context, text, middle - Math.round(textWidth(text) / 2), top + 2 + row * LINE, UI.white),
    );
  });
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
const HEADING_Y = PAGE.top + 3;
const RULE_Y = PAGE.top + STRIP_HEIGHT;
const BODY_Y = RULE_Y + 10;
const BODY_LINE = LINE + 2;
/** Width that announcement text can take up. */
export const ANNOUNCEMENT_WIDTH = TEXT_WIDTH;

export function drawAnnouncement(context: Context, clicks: Clicks, { day, pages, page }: AnnouncementMenu): void {
  drawFrame(context, { panel: PAGE });
  // It is read out at dawn, however long the player has slept since.
  drawTime(context, (day - 1) * CONFIG.time.hoursPerDay * CONFIG.time.ticksPerHour);
  const title = 'Announcement';
  const left = RIGHT - textWidth(title);
  context.fillStyle = UI.amber;
  SPEAKER.forEach((row, down) => {
    [...row].forEach((dot, across) => {
      if (dot === '#') context.fillRect(left - 20 + across, HEADING_Y - 1 + down, 1, 1);
    });
  });
  drawText(context, title, left, HEADING_Y, UI.amber);
  context.fillRect(LEFT, RULE_Y, ANNOUNCEMENT_WIDTH, 1);

  (pages[page] ?? []).slice(0, PAGE_LINES).forEach(({ text, beside, tone }, i) => {
    const y = BODY_Y + i * BODY_LINE;
    drawText(context, text, LEFT, y, TONES[tone]);
    if (beside) drawText(context, beside, LEFT + ANNOUNCEMENT_WIDTH / 2, y, TONES[tone]);
  });
  const next = page === pages.length - 1 ? 'Enter: close' : 'Enter: go on';
  clicks.add(WHOLE_SCREEN, { type: 'press', key: 'Enter' });
  drawHints(context, clicks, `${next}   M: map`, LEFT, HINT_Y, UI.grey);
  drawPageCount(context, page, pages.length, RIGHT, HINT_Y);
}

const SHADE = { dead: 'rgba(0, 0, 0, 0.7)', alive: 'rgba(0, 0, 0, 0.3)' } as const;

/** The end of a run, over what the player last saw. */
export function drawEnd(
  context: Context,
  clicks: Clicks,
  state: GameState,
  player: Contestant,
  { choice, isClubbed }: EndMenu,
  canSave: boolean,
): void {
  const ending = writeEnding(state, isClubbed);
  if (!ending) return;
  drawFrame(context, { picture: WINDOW, panel: TEXT_PANEL });
  context.fillStyle = state.outcome === 'died' ? SHADE.dead : SHADE.alive;
  context.fillRect(WINDOW.left, WINDOW.top, WINDOW.width, WINDOW.height);
  const middle = WINDOW.top + WINDOW.height / 2;
  drawStrip(context, state, player);
  context.fillStyle = PANEL.label;
  context.fillRect(WINDOW.left, middle - 12, WINDOW.width, 24);
  const titleLeft = Math.round((SCREEN.width - textWidth(ending.title)) / 2);
  drawText(context, ending.title, titleLeft, middle - 4, UI.white);

  const lines = wrapText(ending.text, TEXT_WIDTH);
  drawLines(context, lines);
  const y = TEXT_TOP + Math.max(2, lines.length) * LINE + 5;
  const x = drawText(context, 'You lasted ', LEFT, y, UI.grey);
  drawText(context, ending.survived, x, y, UI.white);
  const island = `Island ${state.seed}`;
  drawText(context, island, RIGHT - textWidth(island), y, UI.grey);
  drawChoices(context, clicks, END_CHOICES, choice, y + LINE + 6);
  if (canSave) drawHints(context, clicks, SAVE_HINT, LEFT, HINT_Y, UI.grey);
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
