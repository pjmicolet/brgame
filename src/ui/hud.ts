import {
  actionCost,
  clockAt,
  departureOrder,
  hasDeparted,
  hunger,
  isStarving,
  tiredness,
  type Action,
  type Contestant,
  type GameState,
  type Position,
} from '../sim/index.ts';
import { drawBox, drawDialog, LEFT, LINE, RIGHT, UI, type DialogLine } from './box.ts';
import { zoneStatus, type Risk } from './danger.ts';
import { drawText } from './font.ts';
import { textWidth } from './glyphs.ts';
import { nextTile } from './directions.ts';
import type { Ground } from './ground.ts';
import { drawIslandMap } from './islandMap.ts';
import { drawLook, type LookMenu } from './lookScreen.ts';
import type { NoteDraft } from './noteEditor.ts';
import { drawIcon, ICON_NAMES, ICON_SIZE } from './noteIcons.ts';
import { NOTE_ICONS, type MapNotes } from './notes.ts';
import { BOTTOM_BAR_HEIGHT, SCREEN, TOP_BAR_HEIGHT, VIEW_HEIGHT } from './screen.ts';
import { formatDuration, formatTime, listItems, quadrantName } from './text.ts';

type Context = CanvasRenderingContext2D;

export type Menu =
  | { type: 'help' }
  | { type: 'sleep'; hours: number }
  | { type: 'bag' }
  /** Asking whether to go through with something that would kill the player. */
  | { type: 'danger'; action: Action; risk: Risk }
  | MapMenu
  | LookMenu
  /** `back` is the map if it was open, to return to it. */
  | { type: 'note'; draft: NoteDraft; back: MapMenu | null };

export interface MapMenu {
  type: 'map';
  cursor: Position;
}

export interface HudModel {
  state: GameState;
  player: Contestant;
  /** At most `MESSAGE_LINES` lines. */
  message: readonly string[];
  menu: Menu | null;
  ground: Ground;
  notes: MapNotes;
  /** Alternates, for anything that flashes. */
  blink: boolean;
}

export function drawHud(context: Context, model: HudModel): void {
  const { state, player, message, menu, blink } = model;
  context.clearRect(0, 0, SCREEN.width, SCREEN.height);
  if (menu?.type === 'look') {
    drawLook(context, state, player, menu, message, blink);
    return;
  }
  const map = menu?.type === 'note' ? menu.back : menu?.type === 'map' ? menu : null;
  if (map) {
    drawIslandMap(context, { ...model, cursor: map.cursor });
  } else {
    drawStatus(context, state, player, blink);
    drawMessage(context, message);
  }
  if (!hasDeparted(player, state.time) && !menu) drawWaiting(context, state, player);
  if (menu?.type === 'note') drawNoteEditor(context, menu.draft, blink);
  if (menu?.type === 'help') drawHelp(context, state, player);
  if (menu?.type === 'sleep') drawSleep(context, state, player, menu.hours);
  if (menu?.type === 'danger') drawDanger(context, player, menu.action, menu.risk);
  if (menu?.type === 'bag') drawBag(context, player);
}

function drawStatus(
  context: Context,
  state: GameState,
  player: Contestant,
  blink: boolean,
): void {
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

  const starving = isStarving(player, state.time);
  const emptiness = hunger(player, state.time);
  const hungerLabel = starving ? 'Starving' : 'Hungry';
  const labelColour = starving ? (blink ? UI.white : UI.red) : UI.grey;
  drawText(context, hungerLabel, HUNGER_LEFT - 4 - textWidth(hungerLabel), y, labelColour);
  const hungerColour = starving ? (blink ? UI.red : UI.amber) : emptiness > 0.75 ? UI.red : UI.amber;
  drawBar(context, HUNGER_LEFT, y, emptiness, hungerColour);

  const tired = tiredness(player);
  const barLeft = RIGHT - BAR_WIDTH;
  drawBar(context, barLeft, y, tired, tired < 1 ? UI.blue : UI.red);
  drawText(context, 'Tired', barLeft - 4 - textWidth('Tired'), y, UI.grey);
}

const ZONE_WARNINGS = {
  open: null,
  announced: 'Danger at dawn',
  active: 'Danger zone',
  both: 'Danger zone',
} as const;

/** Black text on a bright strip that ends at `right`. */
function drawTag(context: Context, text: string, right: number, y: number): void {
  const width = textWidth(text) + 6;
  context.fillStyle = UI.amber;
  context.fillRect(right - width, y - 2, width, 11);
  drawText(context, text, right - width + 3, y, UI.black);
}

export const MESSAGE_LINES = 2;
export const MESSAGE_WIDTH = RIGHT - LEFT;

/** A second line of message takes the place of the keys. */
function drawMessage(context: Context, message: readonly string[]): void {
  drawBox(context, 0, VIEW_HEIGHT, SCREEN.width, BOTTOM_BAR_HEIGHT);
  message.forEach((line, i) => drawText(context, line, LEFT, VIEW_HEIGHT + 7 + i * LINE, UI.white));
  if (message.length > 1) return;
  drawKeys(context, 'E search F look R rest C eat B bag M map H help', VIEW_HEIGHT + 7 + LINE);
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
    ['C', 'Eat', cost({ type: 'eat' })],
    ['B', 'Look in your bag', 'no time'],
    ['M', 'Look at the map', 'no time'],
    ['N', 'Write a note', 'no time'],
    ['H', 'Close this', ''],
  ];
  const box = { x: 20, y: 33, width: 216, height: 20 + (lines.length + 1) * LINE };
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

const white = (text: string): DialogLine => ({ text, colour: UI.white });
const grey = (text: string): DialogLine => ({ text, colour: UI.grey });

function drawDanger(context: Context, player: Contestant, action: Action, risk: Risk): void {
  const { position } = player;
  const target = action.type === 'move' ? nextTile(position, action.direction) : position;
  const here = quadrantName(position);
  const there = quadrantName(target);
  const reasons: Readonly<Record<Risk, readonly string[]>> = {
    'enters-zone': [`${there} is a danger zone.`],
    'arrives-after-dawn': ['Dawn comes before you get there,', `and makes ${there} a danger zone.`],
    'stays-past-dawn': ['Dawn comes before you are done,', `and makes ${here} a danger zone.`],
  };
  drawDialog(context, [
    ...reasons[risk].map((text) => ({ text, colour: UI.red })),
    white('Your collar will kill you.'),
    white('Esc to think again'),
    grey('Enter to do it anyway'),
  ]);
}

function drawSleep(context: Context, state: GameState, player: Contestant, hours: number): void {
  const wakeTime = state.time + actionCost(player, { type: 'sleep', hours });
  drawDialog(context, [
    grey('Sleep for how long?'),
    white(`<  ${hours} ${hours === 1 ? 'hour' : 'hours'}  >`),
    grey(`You would wake around ${formatTime(wakeTime)}`),
    grey('Enter to sleep, Esc to stay up'),
  ]);
}

function drawBag(context: Context, player: Contestant): void {
  const items = listItems(player.items);
  drawDialog(context, [
    grey('Your bag'),
    ...(items.length > 0 ? items.map(white) : [white('Empty')]),
    grey('B to close'),
  ]);
}

/** Shown until the player is sent out of the base. */
function drawWaiting(context: Context, state: GameState, player: Contestant): void {
  const order = departureOrder(state);
  const ahead = order
    .slice(0, order.indexOf(player.id))
    .filter((id) => !hasDeparted(state.contestants[id] as Contestant, state.time)).length;
  drawDialog(context, [
    white('You are inside, waiting for your turn.'),
    grey(ahead === 0 ? 'You are next.' : `${ahead} still to leave before you.`),
    grey(`You will be sent out at ${formatTime(player.departsAt)}.`),
  ]);
}

const BAR_WIDTH = 36;
const HUNGER_LEFT = 138;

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
