import {
  actionCost,
  clockAt,
  hunger,
  isStarving,
  tiredness,
  type Action,
  type Contestant,
  type GameState,
  type Position,
} from '../sim/index.ts';
import { drawBox, LEFT, LINE, RIGHT, UI } from './box.ts';
import type { Clicks } from './clicks.ts';
import { zoneStatus, type Risk } from './danger.ts';
import { drawDialog, type DialogLine } from './dialog.ts';
import { drawText } from './font.ts';
import { textWidth } from './glyphs.ts';
import { nextTile } from './directions.ts';
import type { EncounterMenu } from './encounterMenu.ts';
import { drawEncounter } from './encounterScreen.ts';
import { drawFlagBox, drawToast } from './flagBox.ts';
import type { Ground } from './ground.ts';
import { drawClickable, drawHints, WHOLE_SCREEN } from './hints.ts';
import { drawIslandMap } from './islandMap.ts';
import { drawLook, type LookMenu } from './lookScreen.ts';
import type { NoteDraft } from './noteEditor.ts';
import { drawIcon, ICON_NAMES, ICON_SIZE } from './noteIcons.ts';
import { NOTE_ICONS, type MapNotes } from './notes.ts';
import { drawResume, type ResumeMenu } from './resumeScreen.ts';
import {
  drawAnnouncement,
  drawEnd,
  drawOpening,
  type AnnouncementMenu,
  type EndMenu,
  type OpeningMenu,
} from './storyScreens.ts';
import { BOTTOM_BAR_HEIGHT, SCREEN, TOP_BAR_HEIGHT, VIEW_HEIGHT } from './screen.ts';
import { drawPlaceScreen, type PlaceModel } from './placeScreen.ts';
import { formatDuration, formatTime, listItems, quadrantName, ZONE_WARNINGS } from './text.ts';
import { describeWaste, type Waste } from './waste.ts';

type Context = CanvasRenderingContext2D;

export type Menu =
  | { type: 'help' }
  | { type: 'sleep'; hours: number }
  | { type: 'bag' }
  /** Asking whether to go through with something that would kill the player. `back` is an encounter it came up in. */
  | { type: 'danger'; action: Action; risk: Risk; back: EncounterMenu | null }
  | EncounterMenu
  /** Asking whether to spend time on something that would do nothing. */
  | { type: 'waste'; action: Action; waste: Waste }
  /** The player noticed someone. */
  | { type: 'sighting'; lines: readonly string[] }
  | MapMenu
  | LookMenu
  | OpeningMenu
  | AnnouncementMenu
  | EndMenu
  | ResumeMenu
  /** `back` is the map if it was open, to return to it. */
  | { type: 'note'; draft: NoteDraft; back: MapMenu | null };

export interface MapMenu {
  type: 'map';
  cursor: Position;
}

export interface HudModel {
  state: GameState;
  player: Contestant;
  /** At most `linesShown` lines. */
  message: readonly string[];
  /** The place the player is in, or null out on the map. */
  place: PlaceModel | null;
  menu: Menu | null;
  ground: Ground;
  notes: MapNotes;
  /** Alternates, for anything that flashes. */
  blink: boolean;
  /** The comment being typed for a flag, or null. */
  flagging: string | null;
  /** A short notice, or null. */
  toast: string | null;
  /** Whether recordings are written to files by themselves, so that there is no need to save one. */
  writesFiles: boolean;
  isMuted: boolean;
}

/** Draw everything over the world, and note what can be clicked. */
export function drawHud(context: Context, clicks: Clicks, model: HudModel): void {
  clicks.clear();
  context.clearRect(0, 0, SCREEN.width, SCREEN.height);
  drawScreen(context, clicks, model);
  if (model.flagging !== null) drawFlagBox(context, clicks, model.flagging, model.blink);
  if (model.toast !== null) drawToast(context, model.toast);
}

function drawScreen(context: Context, clicks: Clicks, model: HudModel): void {
  const { state, player, message, menu, place, blink } = model;
  switch (menu?.type) {
    case 'look':
      return drawLook(context, clicks, state, player, menu, message, blink);
    case 'opening':
      return drawOpening(context, clicks, menu);
    case 'announcement':
      return drawAnnouncement(context, clicks, menu);
    case 'end':
      return drawEnd(context, clicks, state, menu);
    case 'encounter':
      return drawEncounter(context, clicks, state, player, menu);
    case 'resume':
      return drawResume(context, clicks, menu, !model.writesFiles);
  }
  const map = menu?.type === 'note' ? menu.back : menu?.type === 'map' ? menu : null;
  if (menu?.type === 'danger' && menu.back) {
    drawEncounter(context, clicks, state, player, menu.back);
  } else if (map) {
    drawIslandMap(context, clicks, { ...model, cursor: map.cursor });
  } else if (place) {
    drawPlaceScreen(context, clicks, state, player, place, message);
  } else {
    drawStatus(context, state, player, blink);
    drawMessage(context, clicks, message, model.isMuted);
  }
  if (menu?.type === 'note') drawNoteEditor(context, clicks, menu.draft, blink);
  if (menu?.type === 'help') drawHelp(context, clicks, model);
  if (menu?.type === 'sleep') drawSleep(context, clicks, state, player, menu.hours);
  if (menu?.type === 'danger') drawDanger(context, clicks, player, menu.action, menu.risk);
  if (menu?.type === 'waste') drawWaste(context, clicks, player, menu.waste);
  if (menu?.type === 'sighting') drawSighting(context, clicks, menu.lines);
  if (menu?.type === 'bag') drawBag(context, clicks, player);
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

/** Black text on a bright strip that ends at `right`. */
function drawTag(context: Context, text: string, right: number, y: number): void {
  const width = textWidth(text) + 6;
  context.fillStyle = UI.amber;
  context.fillRect(right - width, y - 2, width, 11);
  drawText(context, text, right - width + 3, y, UI.black);
}

/** Lines of message that fit on the screen at once. */
export const linesShown = (isInPlace: boolean): number => (isInPlace ? 3 : 2);
export const MESSAGE_WIDTH = RIGHT - LEFT;

/** A second line of message takes the place of the keys. */
function drawMessage(context: Context, clicks: Clicks, message: readonly string[], isMuted: boolean): void {
  drawBox(context, 0, VIEW_HEIGHT, SCREEN.width, BOTTOM_BAR_HEIGHT);
  message.forEach((line, i) => drawText(context, line, LEFT, VIEW_HEIGHT + 7 + i * LINE, UI.white));
  if (message.length > 1) return;
  drawKeys(context, clicks, VIEW_HEIGHT + 7 + LINE, isMuted);
}

const KEYS = [
  ['E', 'search'],
  ['F', 'look'],
  ['R', 'rest'],
  ['C', 'eat'],
  ['B', 'bag'],
  ['M', 'map'],
  ['H', 'help'],
] as const;

const NOTE = ['..####.', '..#..#.', '..#..#.', '..#..#.', '###.###', '###.###'];

/** There is only room for a picture of what V does. It is dark while the music is off. */
function drawKeys(context: Context, clicks: Clicks, y: number, isMuted: boolean): void {
  let x = LEFT;
  for (const [key, use] of KEYS) {
    const click = { type: 'press', key } as const;
    x = drawClickable(context, clicks, `${key} `, x, y, UI.white, click);
    x = drawClickable(context, clicks, `${use} `, x, y, UI.grey, click);
  }
  const click = { type: 'press', key: 'V' } as const;
  x = drawClickable(context, clicks, 'V ', x, y, UI.white, click);
  clicks.add({ left: x - 2, top: y - 2, width: 11, height: LINE }, click);
  context.fillStyle = isMuted ? UI.empty : UI.grey;
  NOTE.forEach((row, down) => {
    [...row].forEach((dot, across) => {
      if (dot === '#') context.fillRect(x + across, y + down, 1, 1);
    });
  });
}

function drawHelp(context: Context, clicks: Clicks, { state, player, place, writesFiles, isMuted }: HudModel): void {
  const cost = (action: Action) => formatDuration(actionCost(player, action));
  type Line = readonly [keys: string, use: string, time: string];
  const outside: readonly Line[] = [
    ['Arrows, WASD', 'Walk', cost({ type: 'move', direction: 'north' })],
    ['E', 'Go in and search', cost({ type: 'enter' })],
    ['F', 'Look around', cost({ type: 'scan' })],
  ];
  const inside: readonly Line[] = [
    ['Mouse, arrows', 'Point at things', 'no time'],
    ['Tab', 'Next thing', 'no time'],
    ['Click, Enter', 'Search it', cost({ type: 'inspect', thing: 0 })],
    ['Esc', 'Way out', cost({ type: 'leave' })],
  ];
  const lines: readonly Line[] = [
    ...(place ? inside : outside),
    ['R', 'Rest', cost({ type: 'rest' })],
    ['T', 'Sleep', 'you choose'],
    ['C', 'Eat', cost({ type: 'eat' })],
    ['B', 'Look in your bag', 'no time'],
    ['M', 'Look at the map', 'no time'],
    ['N', 'Write a note', 'no time'],
    ['P or F2', 'Flag this moment', 'no time'],
    ['V', isMuted ? 'Turn the music on' : 'Turn the music off', 'no time'],
    ...(writesFiles ? [] : ([['X', 'Save run to a file', 'no time']] as const)),
    ['H', 'Close this', ''],
  ];
  const height = 20 + (lines.length + 1) * LINE;
  const box = { x: 20, y: Math.round((SCREEN.height - height) / 2), width: 216, height };
  clicks.clear();
  clicks.add(WHOLE_SCREEN, { type: 'press', key: 'Esc' });
  drawBox(context, box.x, box.y, box.width, box.height);
  let y = box.y + 9;
  for (const [keys, use, time] of lines) {
    if (keys === 'X') {
      clicks.add({ left: box.x, top: y - 2, width: box.width, height: LINE }, { type: 'press', key: 'X' });
    }
    drawText(context, keys, box.x + 10, y, UI.white);
    drawText(context, use, box.x + 84, y, UI.grey);
    drawText(context, time, box.x + box.width - 10 - textWidth(time), y, UI.grey);
    y += LINE;
  }
  y += 6;
  drawText(context, 'Island', box.x + 10, y, UI.grey);
  drawText(context, `?seed=${state.seed}`, box.x + 84, y, UI.white);
}

function drawNoteEditor(context: Context, clicks: Clicks, { place, icon, text }: NoteDraft, blink: boolean): void {
  const box = { x: 28, y: 62, width: 200, height: 78 };
  const left = box.x + 10;
  clicks.clear();
  drawBox(context, box.x, box.y, box.width, box.height);
  let y = box.y + 9;
  drawText(context, `Note for ${quadrantName(place)}`, left, y, UI.grey);

  y += 15;
  NOTE_ICONS.forEach((choice, i) => {
    const x = left + 3 + i * 16;
    const isChosen = choice === icon;
    const size = ICON_SIZE + 6;
    clicks.add({ left: x - 3, top: y - 3, width: size, height: size }, { type: 'icon', icon: choice });
    if (isChosen) {
      context.fillStyle = UI.white;
      context.fillRect(x - 3, y - 3, size, size);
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
  drawHints(context, clicks, 'Enter to keep it, Esc to leave it', left, y + LINE - 1, UI.grey);
}

const white = (text: string): DialogLine => ({ text, colour: UI.white });
const grey = (text: string): DialogLine => ({ text, colour: UI.grey });

function drawDanger(context: Context, clicks: Clicks, player: Contestant, action: Action, risk: Risk): void {
  const { position } = player;
  const target = action.type === 'move' ? nextTile(position, action.direction) : position;
  const here = quadrantName(position);
  const there = quadrantName(target);
  const reasons: Readonly<Record<Risk, readonly string[]>> = {
    'enters-zone': [`${there} is a danger zone.`],
    'arrives-after-dawn': ['Dawn comes before you get there,', `and makes ${there} a danger zone.`],
    'stays-past-dawn': ['Dawn comes before you are done,', `and makes ${here} a danger zone.`],
  };
  drawDialog(context, clicks, [
    ...reasons[risk].map((text) => ({ text, colour: UI.red })),
    white('Your collar will kill you.'),
    white('Esc to think again'),
    grey('Enter to do it anyway'),
  ]);
}

function drawWaste(context: Context, clicks: Clicks, player: Contestant, waste: Waste): void {
  drawDialog(context, clicks, [
    ...describeWaste(waste, player).map(white),
    white('Esc to think again'),
    grey('Enter to do it anyway'),
  ]);
}

function drawSighting(context: Context, clicks: Clicks, [seen = '', ...rest]: readonly string[]): void {
  drawDialog(context, clicks, [{ text: seen, colour: UI.amber }, ...rest.map(white), grey('Enter to go on')]);
  clicks.add(WHOLE_SCREEN, { type: 'press', key: 'Enter' });
}

function drawSleep(context: Context, clicks: Clicks, state: GameState, player: Contestant, hours: number): void {
  const wakeTime = state.time + actionCost(player, { type: 'sleep', hours });
  const choice = `<  ${hours} ${hours === 1 ? 'hour' : 'hours'}  >`;
  drawDialog(context, clicks, [
    grey('Sleep for how long?'),
    { ...white(choice), sides: ['Left', 'Right'] },
    grey(`You would wake around ${formatTime(wakeTime)}`),
    grey('Enter to sleep, Esc to stay up'),
  ]);
}

function drawBag(context: Context, clicks: Clicks, player: Contestant): void {
  const items = listItems(player.items);
  drawDialog(context, clicks, [
    grey('Your bag'),
    ...(items.length > 0 ? items.map(white) : [white('Empty')]),
    grey('B to close'),
  ]);
  clicks.add(WHOLE_SCREEN, { type: 'press', key: 'B' });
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
