import {
  CONFIG,
  type Contestant,
  type GameState,
  type Position,
  type Terrain,
} from '../sim/index.ts';
import { LEFT, RIGHT, UI } from './box.ts';
import { zoneStatus, type ZoneStatus } from './danger.ts';
import { drawText, textWidth } from './font.ts';
import { TERRAINS, type Ground } from './ground.ts';
import { SCREEN } from './screen.ts';
import { drawIcon, ICON_NAMES } from './noteIcons.ts';
import { noteAt, type MapNotes } from './notes.ts';
import { formatDayAndTime, isSamePlace, quadrantName } from './text.ts';
import { visibleSites } from './visibility.ts';

type Context = CanvasRenderingContext2D;
type Rgb = readonly [red: number, green: number, blue: number];

const { quadrants, quadrantTiles } = CONFIG.map;
/** Size of a quadrant on the map, in pixels. */
const CELL = 22;
const SIZE = quadrants * CELL;
const ORIGIN = { x: 12, y: 12 } as const;

/** One green phosphor in a few strengths, as on an old monochrome monitor. */
const SCREEN_BLACK: Rgb = [2, 12, 6];
const LAND: Rgb = [8, 52, 24];
const TEXTURE: Rgb = [20, 96, 44];
const PEAK: Rgb = [44, 152, 72];
const GRID: Rgb = [24, 112, 52];
const COAST: Rgb = [72, 224, 112];
const BRIGHT = '#78f8a0';
const MIDDLE = '#38b060';

/** Red means a kill zone and nothing else. */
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
  cursor: Position;
  /** Alternates, to pick out the player and the cursor. */
  blink: boolean;
}

/** Draw the whole island over the full screen. */
export function drawIslandMap(context: Context, model: IslandMapModel): void {
  const { state, player, ground, notes, cursor, blink } = model;
  context.fillStyle = UI.black;
  context.fillRect(0, 0, SCREEN.width, SCREEN.height);
  const image = context.createImageData(SIZE, SIZE);
  paintIsland(image.data, state, ground);
  context.putImageData(image, ORIGIN.x, ORIGIN.y);
  drawLabels(context, cursor);
  for (const { position } of visibleSites(state)) drawBuilding(context, toMap(position));
  // The player and a note on the same tile take turns.
  const underPlayer = noteAt(notes, player.position);
  if (blink || !underPlayer) drawPlayer(context, toMap(player.position), blink);
  for (const note of notes) {
    if (note === underPlayer && blink) continue;
    const { x, y } = toMap(note.place);
    drawIcon(context, note.icon, x - 3, y - 3, UI.white, UI.black);
  }
  drawCursor(context, toMap(cursor), blink);
  drawLegend(context, blink);
  drawFooter(context, model);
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

function drawLabels(context: Context, cursor: Position): void {
  const here = quadrantName(cursor);
  for (let i = 0; i < quadrants; i++) {
    const name = quadrantName({ x: i * quadrantTiles, y: i * quadrantTiles });
    const [letter, number] = [name.slice(0, 1), name.slice(1)];
    const middle = i * CELL + CELL / 2;
    const colour = (label: string) => (here.includes(label) ? UI.white : MIDDLE);
    drawText(context, letter, ORIGIN.x + middle - 2, 3, colour(letter));
    drawText(context, number, 4, ORIGIN.y + middle - 3, colour(number));
  }
}

function drawBuilding(context: Context, { x, y }: Position): void {
  context.fillStyle = UI.black;
  context.fillRect(x - 2, y - 2, 5, 5);
  context.fillStyle = BRIGHT;
  context.fillRect(x - 1, y - 1, 3, 3);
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

const LEGEND_X = ORIGIN.x + SIZE + 6;

function drawLegend(context: Context, blink: boolean): void {
  const zones: readonly (readonly [ZoneStatus, string, string])[] = [
    ['active', 'Closed', 'until dawn'],
    ['announced', 'Closes', 'at dawn'],
    ['both', 'Stays', 'closed'],
  ];
  let y = ORIGIN.y;
  for (const [status, first, second] of zones) {
    drawSwatch(context, LEGEND_X, y, status);
    drawText(context, first, LEGEND_X, y + CELL + 3, BRIGHT);
    drawText(context, second, LEGEND_X, y + CELL + 12, BRIGHT);
    y += CELL + 26;
  }
  drawPlayer(context, { x: LEGEND_X + 4, y: y + 4 }, blink);
  drawText(context, 'You', LEGEND_X + 13, y + 1, BRIGHT);
  drawBuilding(context, { x: LEGEND_X + 4, y: y + 18 });
  drawText(context, 'Building', LEGEND_X + 13, y + 15, BRIGHT);
}

/** A sample area, drawn by the same rule as the map itself. */
function drawSwatch(context: Context, left: number, top: number, status: ZoneStatus): void {
  for (let y = 1; y < CELL; y++) {
    for (let x = 1; x < CELL; x++) {
      const [red, green, blue] = zoneInk(status, x, y, false) ?? LAND;
      context.fillStyle = `rgb(${red} ${green} ${blue})`;
      context.fillRect(left + x - 1, top + y - 1, 1, 1);
    }
  }
}

const PLACE_WARNINGS: Readonly<Record<ZoneStatus, string>> = {
  open: '',
  active: 'Closed until dawn.',
  announced: 'Closes at dawn!',
  both: 'Closed, and stays closed.',
};
const FOOTER_LINE = 11;

/** What is known about the place under the cursor, and the keys that work here. */
function drawFooter(context: Context, { state, player, notes, cursor }: IslandMapModel): void {
  let y = ORIGIN.y + SIZE + 3;
  const isHere = isSamePlace(cursor, player.position);
  let x = drawText(context, quadrantName(cursor), LEFT, y, UI.white) + 5;
  if (isHere) x = drawText(context, 'You are here.', x, y, BRIGHT) + 5;
  drawText(context, PLACE_WARNINGS[zoneStatus(state, cursor)], x, y, RED);
  const now = formatDayAndTime(state.time);
  drawText(context, now, RIGHT - textWidth(now), y, MIDDLE);

  y += FOOTER_LINE;
  const note = noteAt(notes, cursor);
  if (note) {
    drawIcon(context, note.icon, LEFT, y, UI.white);
    drawText(context, note.text || ICON_NAMES[note.icon], LEFT + 11, y, UI.white);
    const seen = formatDayAndTime(note.seenAt);
    drawText(context, seen, RIGHT - textWidth(seen), y, MIDDLE);
  } else {
    const site = visibleSites(state).find(({ position }) => isSamePlace(position, cursor));
    const about = site?.kind === 'base' ? 'Where you started.' : site ? 'A building.' : 'No note.';
    drawText(context, about, LEFT, y, MIDDLE);
  }

  y += FOOTER_LINE;
  const keys = note
    ? 'Enter edit   Backspace remove   Shift jump   M close'
    : 'Enter note   N note your spot   Shift jump   M close';
  drawText(context, keys, LEFT, y, MIDDLE);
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
