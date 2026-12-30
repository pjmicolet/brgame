import { CONFIG, type GameEvent, type GameState } from '../sim/index.ts';
import { textWidth, wrapText } from './glyphs.ts';
import { quadrantName } from './text.ts';

/** What the loudspeakers say at dawn. No causes of death and no killers, ever. */

export type Dawn = Extract<GameEvent, { type: 'dawn' }>;

export interface AnnouncementLine {
  text: string;
  /** More text on the same line, starting half way across. */
  beside?: string;
  tone: 'speech' | 'name' | 'zone';
}

export type AnnouncementPage = readonly AnnouncementLine[];

export const PAGE_LINES = 12;

/** Lines that belong together, kept on one page if they fit on one. */
type Block = AnnouncementLine[];

/**
 * The sim counts anyone killed by this dawn's zones towards the new day, and names them tomorrow.
 * Giving both the names and the number for the day that just ended keeps the figures in step.
 */
export function writeAnnouncement(state: GameState, dawn: Dawn, width: number): AnnouncementPage[] {
  const { day, dead, announced, remaining } = dawn;
  const speech = (text: string): Block =>
    wrapText(text, width).map((line) => ({ text: line, tone: 'speech' }));
  const lastDay = CONFIG.run.days;

  const names = dead.map((id) => {
    const person = state.contestants[id];
    return person ? `${person.name.given} ${person.name.family}` : '';
  });
  const deaths: Block =
    names.length === 0
      ? speech(`No deaths were recorded on day ${day - 1}.`)
      : [...speech(`Deaths recorded on day ${day - 1}:`), ...inColumns(names, width)];

  const zones: Block =
    announced.length > 0
      ? [
          ...speech('From 06:00 tomorrow the danger zones are:'),
          ...wrapText(announced.map(nameOf).join(' '), width).map(
            (text): AnnouncementLine => ({ text, tone: 'zone' }),
          ),
          ...speech('Any collar inside them will be set off.'),
        ]
      : speech('No new danger zones will be named.');

  const blocks = [
    speech(`This is the announcement for day ${day} of ${lastDay}.`),
    deaths,
    speech(`Remaining at the end of day ${day - 1}: ${remaining}.`),
    zones,
  ];
  if (day === lastDay) {
    blocks.push(
      speech(
        'This is the last day. If more than one of you is alive at 06:00 tomorrow, every collar will be set off.',
      ),
    );
  }
  return paginate(blocks);
}

const nameOf = ({ x, y }: { x: number; y: number }): string =>
  quadrantName({ x: x * CONFIG.map.quadrantTiles, y: y * CONFIG.map.quadrantTiles });

/** Two to a line, or one if any is too long for that. */
function inColumns(names: readonly string[], width: number): Block {
  const fits = names.every((name) => textWidth(name) < width / 2 - 4);
  if (!fits) return names.map((text) => ({ text, tone: 'name' }));
  const lines: Block = [];
  for (let i = 0; i < names.length; i += 2) {
    const text = names[i] as string;
    const beside = names[i + 1];
    lines.push({ text, tone: 'name', ...(beside === undefined ? {} : { beside }) });
  }
  return lines;
}

/** Fill pages with blocks, a blank line apart. A block too long for any page runs over several. */
function paginate(blocks: readonly Block[]): AnnouncementPage[] {
  const pages: Block[] = [[]];
  for (const block of blocks) {
    let page = pages[pages.length - 1] as Block;
    if (page.length > 0 && page.length + 1 + block.length > PAGE_LINES) {
      page = [];
      pages.push(page);
    }
    if (page.length > 0) page.push({ text: '', tone: 'speech' });
    for (const line of block) {
      if (page.length === PAGE_LINES) {
        page = [];
        pages.push(page);
      }
      page.push(line);
    }
  }
  return pages;
}
