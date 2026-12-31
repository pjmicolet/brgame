import {
  CONFIG,
  visibleSites,
  type Contestant,
  type GameState,
  type Grave,
  type Position,
  type SiteKind,
  type Ticks,
  type Terrain,
} from '../sim/index.ts';
import { zoneStatus, type ZoneStatus } from './danger.ts';
import type { Clicks, KeyName } from './clicks.ts';
import { drawText } from './font.ts';
import { drawFrame } from './frame.ts';
import { textWidth } from './glyphs.ts';
import { TERRAINS, type Ground } from './ground.ts';
import { drawClickable } from './hints.ts';
import { PAGE, STRIP_HEIGHT, type Point } from './screen.ts';
import { describeLastKnown, lastKnown } from './hunters.ts';
import { drawStrip } from './strip.ts';
import { LEFT, RIGHT, UI } from './style.ts';
import { drawIcon, ICON_NAMES, ICON_SIZE } from './noteIcons.ts';
import { noteAt, type MapNotes, type PlayerNote, type SeenNote } from './notes.ts';
import { describeSeen, formatDayAndTime, isSamePlace, quadrantName } from './text.ts';
import { perLargeArt } from './largeArt.ts';
import { largeWords } from './largeWords.ts';

type Context = CanvasRenderingContext2D;
type Rgb = readonly [red: number, green: number, blue: number];

const { quadrants, quadrantTiles } = CONFIG.map;
/** Size of a quadrant on the map, in pixels. */
const CELL = 20;
const SIZE = quadrants * CELL;
/** Below the strip and the letters, and right of the numbers. */
const ORIGIN = { x: PAGE.left + 12, y: PAGE.top + STRIP_HEIGHT + 9 } as const;

/** One green phosphor in a few strengths, as on an old monochrome monitor. */
const SCREEN_BLACK: Rgb = [2, 12, 6];
const LAND: Rgb = [8, 52, 24];
const TEXTURE: Rgb = [20, 96, 44];
const PEAK: Rgb = [44, 152, 72];
const GRID: Rgb = [24, 112, 52];
const COAST: Rgb = [72, 224, 112];
const BRIGHT = '#78f8a0';
const MIDDLE = '#38b060';

/** Red means a danger zone and nothing else. */
const CLOSED: Rgb = [208, 24, 32];
const CLOSED_SEA: Rgb = [128, 12, 24];
const CLOSING: Rgb = [248, 56, 56];
const STAYING: Rgb = [255, 208, 200];
const RED = '#f85050';
/** Brightness of every second row. */
const SCANLINE = 0.8;

export interface IslandMapModel {
  state: GameState;
  player: Contestant;
  ground: Ground;
  notes: MapNotes;
  graves: readonly Grave[];
  cursor: Position;
  /** Alternates, to pick out the player and the cursor. */
  blink: boolean;
}

/** The whole island, as on an old monitor set in the frame. */
export function drawIslandMap(context: Context, clicks: Clicks, model: IslandMapModel): void {
  const { state, player, ground, notes, graves, cursor, blink } = model;
  drawFrame(context, { picture: PAGE });
  context.fillStyle = UI.black;
  context.fillRect(PAGE.left, PAGE.top, PAGE.width, PAGE.height);
  drawStrip(context, state, player);
  const image = context.createImageData(SIZE, SIZE);
  paintIsland(image.data, state, ground);
  context.putImageData(image, ORIGIN.x, ORIGIN.y);
  drawLabels(context, cursor);
  for (const note of notes) {
    if (note.source === 'automatic' && note.kind === 'ground') drawSeen(context, note);
  }
  const sites = visibleSites(state, player.id);
  for (const { kind, position } of sites) {
    const seen = noteAt(notes, position, 'automatic');
    if (seen) drawSeen(context, seen);
    else drawPlace(context, kind, toMap(position), false);
  }
  for (const { position } of graves) {
    drawGrave(context, toMap(position), sites.some((site) => isSamePlace(site.position, position)));
  }
  const hunters = lastKnown(state);
  for (const { position } of hunters) drawLastKnown(context, position);
  drawPlayer(context, toMap(player.position), blink);
  for (const note of notes) if (note.source === 'player') drawPin(context, note);
  drawCursor(context, toMap(cursor), blink);
  drawLegend(context, blink, graves.length > 0, hunters.length > 0);
  drawKeys(context, clicks, noteAt(notes, cursor, 'player') !== null);
  drawFooter(context, model);
  clicks.add({ left: ORIGIN.x, top: ORIGIN.y, width: SIZE, height: SIZE }, { type: 'point-on-map' });
}

function paintIsland(data: Uint8ClampedArray, state: GameState, ground: Ground): void {
  const statuses = Array.from({ length: quadrants * quadrants }, (_, i) =>
    zoneStatus(state, {
      x: (i % quadrants) * quadrantTiles,
      y: Math.floor(i / quadrants) * quadrantTiles,
    }),
  );
  const { width, height } = ground.levels[0] as Ground['levels'][number];
  const terrainOf = (x: number, y: number): Terrain => {
    if (x < 0 || y < 0 || x >= SIZE || y >= SIZE) return 'sea';
    const column = Math.floor(((x + 0.5) * width) / SIZE);
    const row = Math.floor(((y + 0.5) * height) / SIZE);
    return TERRAINS[ground.terrain[row * width + column] ?? 0] ?? 'sea';
  };

  for (let y = 0; y < SIZE; y++) {
    const glow = y % 2 === 0 ? 1 : SCANLINE;
    for (let x = 0; x < SIZE; x++) {
      const terrain = terrainOf(x, y);
      const isSea = terrain === 'sea';
      const status = statuses[Math.floor(y / CELL) * quadrants + Math.floor(x / CELL)] as ZoneStatus;
      const isCoast =
        !isSea &&
        (terrainOf(x - 1, y) === 'sea' ||
          terrainOf(x + 1, y) === 'sea' ||
          terrainOf(x, y - 1) === 'sea' ||
          terrainOf(x, y + 1) === 'sea');
      const onGrid = x % CELL === 0 || y % CELL === 0;
      const colour =
        zoneInk(status, x % CELL, y % CELL, isSea) ??
        (isCoast ? COAST : onGrid ? GRID : isSea ? SCREEN_BLACK : terrainInk(terrain, x, y));
      data.set([colour[0] * glow, colour[1] * glow, colour[2] * glow, 255], (y * SIZE + x) * 4);
    }
  }
}

/** Terrain as simple patterns: plain fields, dotted hills, speckled forest and peaked mountains. */
function terrainInk(terrain: Terrain, x: number, y: number): Rgb {
  switch (terrain) {
    case 'forest':
      return (x + y) % 2 === 0 ? TEXTURE : LAND;
    case 'hill':
      return y % 4 === 0 && (x + y / 2) % 4 === 0 ? TEXTURE : LAND;
    case 'mountain':
      return y % 4 === Math.abs((x % 6) - 3) ? PEAK : LAND;
    default:
      return LAND;
  }
}

/**
 * How a zone covers its area, given a place inside it: closed is a solid fill, closing is stripes
 * and an outline with the map showing between, and closed today and tomorrow is pale stripes on
 * the solid fill. The patterns differ, so they can be told apart without seeing the colours.
 */
function zoneInk(status: ZoneStatus, x: number, y: number, isSea: boolean): Rgb | null {
  if (status === 'open' || x === 0 || y === 0) return null;
  if (status !== 'active') {
    const onOutline = x === 1 || y === 1 || x === CELL - 1 || y === CELL - 1;
    if (onOutline || (x + y) % 6 < 2) return status === 'both' ? STAYING : CLOSING;
  }
  if (status === 'announced') return null;
  return isSea ? CLOSED_SEA : CLOSED;
}

/** Centre of a tile on the screen. */
const toMap = ({ x, y }: Position): Position => ({
  x: ORIGIN.x + Math.floor(((x + 0.5) * CELL) / quadrantTiles),
  y: ORIGIN.y + Math.floor(((y + 0.5) * CELL) / quadrantTiles),
});

/** The tile at a place on the screen. The opposite of `toMap`. */
export const tileAt = ({ x, y }: Point): Position => ({
  x: toTile(x - ORIGIN.x),
  y: toTile(y - ORIGIN.y),
});
const toTile = (pixels: number): number =>
  Math.min(quadrants * quadrantTiles - 1, Math.max(0, Math.floor(((pixels + 0.5) * quadrantTiles) / CELL)));

function drawLabels(context: Context, cursor: Position): void {
  const here = quadrantName(cursor);
  for (let i = 0; i < quadrants; i++) {
    const name = quadrantName({ x: i * quadrantTiles, y: i * quadrantTiles });
    const [letter, number] = [name.slice(0, 1), name.slice(1)];
    const middle = i * CELL + CELL / 2;
    const colour = (label: string) => (here.includes(label) ? UI.white : MIDDLE);
    drawText(context, letter, ORIGIN.x + middle - 2, ORIGIN.y - 8, colour(letter));
    drawText(context, number, ORIGIN.x - 8, ORIGIN.y + middle - 3, colour(number));
  }
}

/** Places keep to the green of the map. Notes written by the player are white pins above them. */
const PLACE_ART: Readonly<Record<SiteKind | 'ground', readonly string[]>> = {
  lot: ['###', '###', '###'],
  base: ['#######', '#.....#', '#.###.#', '#.###.#', '#.###.#', '#.....#', '#######'],
  cache: ['#####', '#.#.#', '#####', '#.#.#', '#####'],
  food: ['..#..', '.###.', '#####', '#####', '.#.#.'],
  ...perLargeArt(({ icon }) => icon),
  ground: ['#...#', '.#.#.', '..#..'],
};
const SEARCHED_LOT = ['#####', '#...#', '#...#', '#...#', '#####'];

/** Places the player has been all through are dimmed. */
function drawSeen(context: Context, { kind, place, searched }: SeenNote): void {
  const isSpent = searched === 'everything' || searched === 'picked-clean';
  drawPlace(context, kind, toMap(place), searched !== 'nothing', isSpent ? MIDDLE : BRIGHT);
}

function drawPlace(
  context: Context,
  kind: SiteKind | 'ground',
  { x, y }: Position,
  isSearched: boolean,
  colour = BRIGHT,
): void {
  const art = kind === 'lot' && isSearched ? SEARCHED_LOT : PLACE_ART[kind];
  const [width, height] = [art[0]?.length ?? 0, art.length];
  const [left, top] = [x - (width >> 1), y - (height >> 1)];
  context.fillStyle = UI.black;
  context.fillRect(left - 1, top - 1, width + 2, height + 2);
  context.fillStyle = colour;
  art.forEach((row, down) => {
    for (let across = 0; across < width; across++) {
      if (row[across] === '#') context.fillRect(left + across, top + down, 1, 1);
    }
  });
}

/** A small cross, dimmer than any building. */
const GRAVE_MARK = ['.#.', '###', '.#.', '.#.'];

function drawGrave(context: Context, { x, y }: Position, isOnSite: boolean): void {
  // Beside the mark of a building, which stays whole.
  const left = x - 1 - (isOnSite ? 4 : 0);
  const top = y - 2;
  context.fillStyle = UI.black;
  context.fillRect(left - 1, top - 1, 5, 6);
  context.fillStyle = MIDDLE;
  GRAVE_MARK.forEach((row, down) => {
    for (let across = 0; across < row.length; across++) {
      if (row[across] === '#') context.fillRect(left + across, top + down, 1, 1);
    }
  });
}

/** A framed picture on a stalk, clear of whatever is at the place itself. */
function drawPin(context: Context, { icon, place }: PlayerNote): void {
  const { x, y } = toMap(place);
  const size = ICON_SIZE + 4;
  const isBelow = y - size - 5 < ORIGIN.y;
  const top = isBelow ? y + 5 : y - size - 5;
  const left = Math.min(ORIGIN.x + SIZE - size, Math.max(ORIGIN.x, x - (size >> 1)));
  context.fillStyle = UI.white;
  context.fillRect(left, top, size, size);
  context.fillRect(x, isBelow ? y + 3 : top + size, 1, 2);
  drawIcon(context, icon, left + 2, top + 2, UI.black);
}

/**
 * Someone was asking about the player in this area, as they were told. They know no more than the area, so it is in the
 * middle of it. It is a note of what was true then, and stays where it is.
 */
function drawLastKnown(context: Context, position: Position): void {
  const middleOf = (at: number) => (Math.floor(at / quadrantTiles) + 0.5) * CELL;
  const [x, y] = [ORIGIN.x + middleOf(position.x), ORIGIN.y + middleOf(position.y)];
  drawIcon(context, 'person', x - (ICON_SIZE >> 1), y - (ICON_SIZE >> 1), BRIGHT, UI.black);
}

const PLAYER_MARK = [
  '...kkk...',
  '..kkwkk..',
  '.kkwwwkk.',
  'kkwwwwwkk',
  'kwwwwwwwk',
  'kkwwwwwkk',
  '.kkwwwkk.',
  '..kkwkk..',
  '...kkk...',
];

function drawPlayer(context: Context, { x, y }: Position, blink: boolean): void {
  const middle = Math.floor(PLAYER_MARK.length / 2);
  PLAYER_MARK.forEach((row, down) => {
    [...row].forEach((character, across) => {
      if (character === '.') return;
      context.fillStyle = character === 'k' ? UI.black : blink ? UI.white : BRIGHT;
      context.fillRect(x + across - middle, y + down - middle, 1, 1);
    });
  });
}

const LEGEND_X = ORIGIN.x + SIZE + 5;
const SWATCH = 12;

function drawLegend(context: Context, blink: boolean, hasGraves: boolean, hasHeard: boolean): void {
  const zones: readonly (readonly [ZoneStatus, string])[] = [
    ['active', 'until dawn'],
    ['announced', 'from dawn'],
    ['both', 'stays one'],
  ];
  let y = ORIGIN.y;
  drawText(context, 'Danger zone', LEGEND_X, y, BRIGHT);
  y += 11;
  for (const [status, when] of zones) {
    drawSwatch(context, LEGEND_X, y, status);
    drawText(context, when, LEGEND_X + SWATCH + 4, y + 2, BRIGHT);
    y += SWATCH + 1;
  }
  y += 2;
  const middle = LEGEND_X + 4;
  drawPlayer(context, { x: middle, y: y + 4 }, blink);
  drawText(context, 'You', LEGEND_X + 13, y + 1, BRIGHT);
  drawPlace(context, 'base', { x: middle, y: y + 15 }, false);
  drawText(context, 'Base', LEGEND_X + 13, y + 12, BRIGHT);
  drawPlace(context, 'lot', { x: middle, y: y + 26 }, false);
  drawText(context, 'Building', LEGEND_X + 13, y + 23, BRIGHT);
  drawPlace(context, 'lot', { x: middle, y: y + 37 }, true);
  drawText(context, 'Searched', LEGEND_X + 13, y + 34, BRIGHT);
  let row = y + 44;
  if (hasGraves) {
    drawGrave(context, { x: middle, y: row + 3 }, false);
    drawText(context, 'Grave', LEGEND_X + 13, row, BRIGHT);
    row += 10;
  }
  if (!hasHeard) return;
  drawIcon(context, 'person', middle - (ICON_SIZE >> 1), row, BRIGHT);
  drawText(context, 'Last known', LEGEND_X + 13, row, BRIGHT);
}

/** A small sample area, drawn by the same rule as the map itself. */
function drawSwatch(context: Context, left: number, top: number, status: ZoneStatus): void {
  const last = SWATCH - 1;
  for (let y = 0; y < SWATCH; y++) {
    for (let x = 0; x < SWATCH; x++) {
      const inCell = (at: number) => (at === last ? CELL - 1 : at + 1);
      const [red, green, blue] = zoneInk(status, inCell(x), inCell(y), false) ?? LAND;
      context.fillStyle = `rgb(${red} ${green} ${blue})`;
      context.fillRect(left + x, top + y, 1, 1);
    }
  }
}

/** Under the legend. Holding shift has nothing to click. */
function drawKeys(context: Context, clicks: Clicks, hasNote: boolean): void {
  const keys: readonly (readonly [text: string, key: KeyName | null])[] = [
    [hasNote ? 'Enter: edit' : 'Enter: note', 'Enter'],
    ...(hasNote ? ([['Del: remove', 'Backspace']] as const) : []),
    ['N: your spot', 'N'],
    ['Shift: jump', null],
    ['M: close', 'M'],
  ];
  let y = ORIGIN.y + SIZE - keys.length * KEY_LINE;
  for (const [text, key] of keys) {
    if (key) drawClickable(context, clicks, text, LEGEND_X, y, MIDDLE, { type: 'press', key });
    else drawText(context, text, LEGEND_X, y, MIDDLE);
    y += KEY_LINE;
  }
}
const KEY_LINE = 10;

const PLACE_WARNINGS: Readonly<Record<ZoneStatus, string>> = {
  open: '',
  active: 'Danger zone until dawn.',
  announced: 'Danger zone from dawn!',
  both: 'Stays a danger zone.',
};
const FOOTER_LINE = 9;
/** Room for what is known of a place, leaving space for the longest date. */
const SEEN_WIDTH = RIGHT - LEFT - 42;

/** What is known about the place under the cursor, and what the player wrote there. */
function drawFooter(context: Context, { state, player, notes, cursor }: IslandMapModel): void {
  let y = ORIGIN.y + SIZE + 3;
  const dated = (time: Ticks) => {
    const text = formatDayAndTime(time);
    drawText(context, text, RIGHT - textWidth(text), y, MIDDLE);
  };
  let x = drawText(context, quadrantName(cursor), LEFT, y, UI.white) + 5;
  if (isSamePlace(cursor, player.position)) {
    x = drawText(context, 'You are here.', x, y, BRIGHT) + 5;
  }
  drawText(context, PLACE_WARNINGS[zoneStatus(state, cursor)], x, y, RED);

  y += FOOTER_LINE;
  const seen = noteAt(notes, cursor, 'automatic');
  const sites = visibleSites(state, player.id);
  const site = sites.find(({ position }) => isSamePlace(position, cursor));
  if (seen) {
    drawText(context, describeSeen(seen, SEEN_WIDTH), LEFT, y, BRIGHT);
    dated(seen.seenAt);
  } else if (site) {
    const name = largeWords(site.kind)?.name ?? 'Building';
    const about = site.kind === 'base' ? 'The base, where you started.' : `${name}. Not searched yet.`;
    drawText(context, about, LEFT, y, BRIGHT);
  }

  y += FOOTER_LINE;
  const note = noteAt(notes, cursor, 'player');
  if (note) {
    drawIcon(context, note.icon, LEFT, y, UI.white);
    drawText(context, note.text || ICON_NAMES[note.icon], LEFT + 11, y, UI.white);
    dated(note.seenAt);
  }

  // For the whole area, so it can wait until the cursor is off a place with notes of its own.
  const hunter = lastKnown(state).find(({ position }) => quadrantName(position) === quadrantName(cursor));
  if (!hunter || (note && (seen || site))) return;
  if (note) y -= FOOTER_LINE;
  drawText(context, describeLastKnown(hunter), LEFT, y, BRIGHT);
  dated(hunter.time);
}

function drawCursor(context: Context, { x, y }: Position, blink: boolean): void {
  const reach = 7;
  context.fillStyle = blink ? UI.white : BRIGHT;
  for (const side of [-1, 1]) {
    for (const end of [-1, 1]) {
      for (let i = 0; i < 4; i++) {
        context.fillRect(x + side * reach, y + end * (reach - i), 1, 1);
        context.fillRect(x + side * (reach - i), y + end * reach, 1, 1);
      }
    }
  }
}
