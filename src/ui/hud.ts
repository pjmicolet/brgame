import {
  actionCost,
  clockAt,
  isInActiveZone,
  tiredness,
  type Action,
  type Contestant,
  type Direction,
  type GameState,
  type Position,
} from '../sim/index.ts';
import { drawBox, LEFT, LINE, RIGHT, UI } from './box.ts';
import { zoneStatus } from './danger.ts';
import { drawText, textWidth } from './font.ts';
import { nextTile } from './directions.ts';
import type { Ground } from './ground.ts';
import { drawIslandMap } from './islandMap.ts';
import type { NoteDraft } from './noteEditor.ts';
import { drawIcon, ICON_NAMES, ICON_SIZE } from './noteIcons.ts';
import { NOTE_ICONS, type MapNotes } from './notes.ts';
import { BOTTOM_BAR_HEIGHT, SCREEN, TOP_BAR_HEIGHT, VIEW_HEIGHT } from './screen.ts';
import { formatDuration, formatTime, quadrantName } from './text.ts';

type Context = CanvasRenderingContext2D;

export type Menu =
  | { type: 'help' }
  | { type: 'sleep'; hours: number }
  | { type: 'danger'; direction: Direction }
  | MapMenu
  /** `back` is the map if it was open, to return to it. */
  | { type: 'note'; draft: NoteDraft; back: MapMenu | null };

export interface MapMenu {
  type: 'map';
  cursor: Position;
}

export interface HudModel {
  state: GameState;
  player: Contestant;
  message: string;
  menu: Menu | null;
  ground: Ground;
  notes: MapNotes;
  /** Alternates while a menu is open, for anything that flashes. */
  blink: boolean;
}

export function drawHud(context: Context, model: HudModel): void {
  const { state, player, message, menu, blink } = model;
  context.clearRect(0, 0, SCREEN.width, SCREEN.height);
  const map = menu?.type === 'note' ? menu.back : menu?.type === 'map' ? menu : null;
  if (map) {
    drawIslandMap(context, { ...model, cursor: map.cursor });
  } else {
    drawStatus(context, state, player);
    drawMessage(context, message);
  }
  if (menu?.type === 'note') drawNoteEditor(context, menu.draft, blink);
  if (menu?.type === 'help') drawHelp(context, state, player);
  if (menu?.type === 'sleep') drawSleep(context, state, player, menu.hours);
  if (menu?.type === 'danger') drawDanger(context, state, player, menu.direction);
}

function drawStatus(context: Context, state: GameState, player: Contestant): void {
  drawBox(context, 0, 0, SCREEN.width, TOP_BAR_HEIGHT);
  const { day, isNight } = clockAt(state.time);
  let y = 7;
  let x = drawText(context, `Day ${day}`, LEFT, y, UI.white) + 8;
  x = drawText(context, formatTime(state.time), x, y, UI.white) + 8;
  drawSkyIcon(context, x, y, isNight);
  drawText(context, isNight ? 'Night' : 'Daylight', x + 11, y, isNight ? UI.blue : UI.amber);
  const place = `Area ${quadrantName(player.position)}`;
  const placeLeft = RIGHT - textWidth(place);
  drawText(context, place, placeLeft, y, UI.white);
  const warning = ZONE_WARNINGS[zoneStatus(state, player.position)];
  if (warning) drawTag(context, warning, placeLeft - 5, y);

  y += LINE;
  const { health, maxHealth } = player;
  x = drawText(context, 'Health', LEFT, y, UI.grey) + 4;
  const share = health / maxHealth;
  x = drawBar(context, x, y, share, share > 0.5 ? UI.green : share > 0.25 ? UI.amber : UI.red) + 4;
  drawText(context, String(health), x, y, UI.white);

  const tired = tiredness(player);
  const barLeft = RIGHT - BAR_WIDTH;
  drawBar(context, barLeft, y, tired, tired < 1 ? UI.blue : UI.red);
  drawText(context, 'Tired', barLeft - 4 - textWidth('Tired'), y, UI.grey);
}

const ZONE_WARNINGS = {
  open: null,
  announced: 'Closes at dawn',
  active: 'Closed area',
  both: 'Closed area',
} as const;

/** Black text on a bright strip that ends at `right`. */
function drawTag(context: Context, text: string, right: number, y: number): void {
  const width = textWidth(text) + 6;
  context.fillStyle = UI.amber;
  context.fillRect(right - width, y - 2, width, 11);
  drawText(context, text, right - width + 3, y, UI.black);
}

function drawMessage(context: Context, message: string): void {
  drawBox(context, 0, VIEW_HEIGHT, SCREEN.width, BOTTOM_BAR_HEIGHT);
  drawText(context, message, LEFT, VIEW_HEIGHT + 7, UI.white);
  drawKeys(context, 'E search F look R rest T sleep N note M map H help', VIEW_HEIGHT + 7 + LINE);
}

/** Text where single capital letters are keys, picked out in white. */
function drawKeys(context: Context, text: string, y: number): void {
  let x = LEFT;
  for (const word of text.split(' ')) {
    x = drawText(context, `${word} `, x, y, /^[A-Z]$/.test(word) ? UI.white : UI.grey);
  }
}

function drawHelp(context: Context, state: GameState, player: Contestant): void {
  const cost = (action: Action) => formatDuration(actionCost(player, action));
  const lines: readonly (readonly [keys: string, use: string, time: string])[] = [
    ['Arrows, WASD', 'Walk', cost({ type: 'move', direction: 'north' })],
    ['E', 'Search here', cost({ type: 'search' })],
    ['F', 'Look around', cost({ type: 'scan' })],
    ['R', 'Rest', cost({ type: 'rest' })],
    ['T', 'Sleep', 'you choose'],
    ['M', 'Look at the map', 'no time'],
    ['N', 'Write a note', 'no time'],
    ['H', 'Close this', ''],
  ];
  const box = { x: 20, y: 40, width: 216, height: 26 + (lines.length + 1) * LINE };
  drawBox(context, box.x, box.y, box.width, box.height);
  let y = box.y + 9;
  for (const [keys, use, time] of lines) {
    drawText(context, keys, box.x + 10, y, UI.white);
    drawText(context, use, box.x + 84, y, UI.grey);
    drawText(context, time, box.x + box.width - 10 - textWidth(time), y, UI.grey);
    y += LINE;
  }
  y += 6;
  drawText(context, 'Island', box.x + 10, y, UI.grey);
  drawText(context, `?seed=${state.seed}`, box.x + 84, y, UI.white);
}

function drawNoteEditor(context: Context, { place, icon, text }: NoteDraft, blink: boolean): void {
  const box = { x: 28, y: 62, width: 200, height: 78 };
  const left = box.x + 10;
  drawBox(context, box.x, box.y, box.width, box.height);
  let y = box.y + 9;
  drawText(context, `Note for ${quadrantName(place)}`, left, y, UI.grey);

  y += 15;
  NOTE_ICONS.forEach((choice, i) => {
    const x = left + 3 + i * 16;
    const isChosen = choice === icon;
    if (isChosen) {
      context.fillStyle = UI.white;
      context.fillRect(x - 3, y - 3, ICON_SIZE + 6, ICON_SIZE + 6);
    }
    drawIcon(context, choice, x, y, isChosen ? UI.black : UI.grey, isChosen ? UI.white : UI.black);
  });
  drawText(context, ICON_NAMES[icon], left + 4 + NOTE_ICONS.length * 16, y, UI.white);

  y += 16;
  const end = drawText(context, text, left, y, UI.white);
  context.fillStyle = blink ? UI.white : UI.black;
  context.fillRect(end, y + 7, 4, 1);

  y += 13;
  drawText(context, 'Type a short note. Left, right: picture', left, y, UI.grey);
  drawText(context, 'Enter to keep it, Esc to leave it', left, y + LINE - 1, UI.grey);
}

function drawDanger(
  context: Context,
  state: GameState,
  player: Contestant,
  direction: Direction,
): void {
  const target = nextTile(player.position, direction);
  const isClosed = isInActiveZone(state, target);
  const danger = isClosed ? 'is a closed area.' : 'closes before you get there.';
  const box = { x: 36, y: 68, width: 184, height: 62 };
  drawBox(context, box.x, box.y, box.width, box.height);
  const centre = (text: string, y: number, colour: string) =>
    drawText(context, text, Math.round(box.x + (box.width - textWidth(text)) / 2), y, colour);
  centre(`${quadrantName(target)} ${danger}`, box.y + 9, UI.red);
  centre('Your collar will kill you there.', box.y + 21, UI.white);
  centre('Esc to stay back', box.y + 34, UI.white);
  centre('Enter to walk in anyway', box.y + 46, UI.grey);
}

function drawSleep(context: Context, state: GameState, player: Contestant, hours: number): void {
  const box = { x: 44, y: 76, width: 168, height: 62 };
  drawBox(context, box.x, box.y, box.width, box.height);
  const centre = (text: string, y: number, colour: string) =>
    drawText(context, text, Math.round(box.x + (box.width - textWidth(text)) / 2), y, colour);
  centre('Sleep for how long?', box.y + 9, UI.grey);
  centre(`<  ${hours} ${hours === 1 ? 'hour' : 'hours'}  >`, box.y + 22, UI.white);
  const wakeTime = state.time + actionCost(player, { type: 'sleep', hours });
  centre(`You would wake around ${formatTime(wakeTime)}`, box.y + 34, UI.grey);
  centre('Enter to sleep, Esc to stay up', box.y + 46, UI.grey);
}

const BAR_WIDTH = 52;

/** Returns the x position just after the bar. */
function drawBar(context: Context, x: number, y: number, share: number, colour: string): number {
  context.fillStyle = UI.white;
  context.fillRect(x, y, BAR_WIDTH, 7);
  context.fillStyle = UI.empty;
  context.fillRect(x + 1, y + 1, BAR_WIDTH - 2, 5);
  context.fillStyle = colour;
  const filled = Math.round((BAR_WIDTH - 2) * share);
  context.fillRect(x + 1, y + 1, share > 0 ? Math.max(1, filled) : 0, 5);
  return x + BAR_WIDTH;
}

const SUN = ['...#...', '.#...#.', '..###..', '#.###.#', '..###..', '.#...#.', '...#...'];
const MOON = ['..###..', '.##....', '##.....', '##.....', '##.....', '.##...#', '..####.'];

function drawSkyIcon(context: Context, x: number, y: number, isNight: boolean): void {
  context.fillStyle = isNight ? UI.blue : UI.amber;
  (isNight ? MOON : SUN).forEach((row, down) => {
    for (let across = 0; across < row.length; across++) {
      if (row[across] === '#') context.fillRect(x + across, y + down, 1, 1);
    }
  });
}
