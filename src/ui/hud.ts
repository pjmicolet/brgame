import {
  actionCost,
  clockAt,
  CONFIG,
  type Action,
  type Contestant,
  type GameState,
} from '../sim/index.ts';
import { drawText, textWidth } from './font.ts';
import { BOTTOM_BAR_HEIGHT, SCREEN, TOP_BAR_HEIGHT, VIEW_HEIGHT } from './screen.ts';
import { formatDuration, formatTime, quadrantName } from './text.ts';

const WHITE = '#f8f8f8';
const GREY = '#a0a0b0';
const DIM = '#606070';
const BLACK = '#000000';
const RED = '#e04840';
const GREEN = '#58b848';
const AMBER = '#e0a838';
const BLUE = '#88a8f8';
const EMPTY = '#383840';

const LEFT = 8;
const RIGHT = SCREEN.width - LEFT;
const LINE = 12;

type Context = CanvasRenderingContext2D;

export type Menu = { type: 'help' } | { type: 'sleep'; hours: number };

export interface HudModel {
  state: GameState;
  player: Contestant;
  message: string;
  menu: Menu | null;
}

export function drawHud(context: Context, { state, player, message, menu }: HudModel): void {
  context.clearRect(0, 0, SCREEN.width, SCREEN.height);
  drawStatus(context, state, player);
  drawMessage(context, message, state.seed);
  if (menu?.type === 'help') drawHelp(context, state, player);
  if (menu?.type === 'sleep') drawSleep(context, state, player, menu.hours);
}

function drawStatus(context: Context, state: GameState, player: Contestant): void {
  drawBox(context, 0, 0, SCREEN.width, TOP_BAR_HEIGHT);
  const { day, isNight } = clockAt(state.time);
  let y = 7;
  let x = drawText(context, `Day ${day}`, LEFT, y, WHITE) + 8;
  x = drawText(context, formatTime(state.time), x, y, WHITE) + 8;
  drawSkyIcon(context, x, y, isNight);
  drawText(context, isNight ? 'Night' : 'Daylight', x + 11, y, isNight ? BLUE : AMBER);
  const place = `Area ${quadrantName(player.position)}`;
  drawText(context, place, RIGHT - textWidth(place), y, WHITE);

  y += LINE;
  const { health, maxHealth, fatigue } = player;
  x = drawText(context, 'Health', LEFT, y, GREY) + 4;
  const share = health / maxHealth;
  x = drawBar(context, x, y, share, share > 0.5 ? GREEN : share > 0.25 ? AMBER : RED) + 4;
  drawText(context, String(health), x, y, WHITE);

  const limit = CONFIG.sleep.exhaustedAfterHours * CONFIG.time.ticksPerHour;
  const tiredness = Math.min(1, fatigue / limit);
  const barLeft = RIGHT - BAR_WIDTH;
  drawBar(context, barLeft, y, tiredness, tiredness < 1 ? BLUE : RED);
  drawText(context, 'Tired', barLeft - 4 - textWidth('Tired'), y, GREY);
}

function drawMessage(context: Context, message: string, seed: number): void {
  drawBox(context, 0, VIEW_HEIGHT, SCREEN.width, BOTTOM_BAR_HEIGHT);
  drawText(context, message, LEFT, VIEW_HEIGHT + 7, WHITE);
  drawKeys(context, 'E search  F look  R rest  T sleep  H help', VIEW_HEIGHT + 7 + LINE);
  const name = String(seed);
  drawText(context, name, RIGHT - textWidth(name), VIEW_HEIGHT + 7 + LINE, DIM);
}

/** Text where single capital letters are keys, picked out in white. */
function drawKeys(context: Context, text: string, y: number): void {
  let x = LEFT;
  for (const word of text.split(' ')) {
    x = drawText(context, `${word} `, x, y, /^[A-Z]$/.test(word) ? WHITE : GREY);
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
    ['H', 'Close this', ''],
  ];
  const box = { x: 20, y: 48, width: 216, height: 26 + (lines.length + 1) * LINE };
  drawBox(context, box.x, box.y, box.width, box.height);
  let y = box.y + 9;
  for (const [keys, use, time] of lines) {
    drawText(context, keys, box.x + 10, y, WHITE);
    drawText(context, use, box.x + 84, y, GREY);
    drawText(context, time, box.x + box.width - 10 - textWidth(time), y, GREY);
    y += LINE;
  }
  y += 6;
  drawText(context, 'Island', box.x + 10, y, GREY);
  drawText(context, `?seed=${state.seed}`, box.x + 84, y, WHITE);
}

function drawSleep(context: Context, state: GameState, player: Contestant, hours: number): void {
  const box = { x: 44, y: 76, width: 168, height: 62 };
  drawBox(context, box.x, box.y, box.width, box.height);
  const centre = (text: string, y: number, colour: string) =>
    drawText(context, text, Math.round(box.x + (box.width - textWidth(text)) / 2), y, colour);
  centre('Sleep for how long?', box.y + 9, GREY);
  centre(`<  ${hours} ${hours === 1 ? 'hour' : 'hours'}  >`, box.y + 22, WHITE);
  const wakeTime = state.time + actionCost(player, { type: 'sleep', hours });
  centre(`You would wake around ${formatTime(wakeTime)}`, box.y + 34, GREY);
  centre('Enter to sleep, Esc to stay up', box.y + 46, GREY);
}

function drawBox(context: Context, x: number, y: number, width: number, height: number): void {
  context.fillStyle = BLACK;
  context.fillRect(x, y, width, height);
  context.fillStyle = WHITE;
  // Corners are left out to round the border.
  context.fillRect(x + 3, y + 1, width - 6, 2);
  context.fillRect(x + 3, y + height - 3, width - 6, 2);
  context.fillRect(x + 1, y + 3, 2, height - 6);
  context.fillRect(x + width - 3, y + 3, 2, height - 6);
}

const BAR_WIDTH = 52;

/** Returns the x position just after the bar. */
function drawBar(context: Context, x: number, y: number, share: number, colour: string): number {
  context.fillStyle = WHITE;
  context.fillRect(x, y, BAR_WIDTH, 7);
  context.fillStyle = EMPTY;
  context.fillRect(x + 1, y + 1, BAR_WIDTH - 2, 5);
  context.fillStyle = colour;
  const filled = Math.round((BAR_WIDTH - 2) * share);
  context.fillRect(x + 1, y + 1, share > 0 ? Math.max(1, filled) : 0, 5);
  return x + BAR_WIDTH;
}

const SUN = ['...#...', '.#...#.', '..###..', '#.###.#', '..###..', '.#...#.', '...#...'];
const MOON = ['..###..', '.##....', '##.....', '##.....', '##.....', '.##...#', '..####.'];

function drawSkyIcon(context: Context, x: number, y: number, isNight: boolean): void {
  context.fillStyle = isNight ? BLUE : AMBER;
  (isNight ? MOON : SUN).forEach((row, down) => {
    for (let across = 0; across < row.length; across++) {
      if (row[across] === '#') context.fillRect(x + across, y + down, 1, 1);
    }
  });
}
