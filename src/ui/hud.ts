import {
  actionCost,
  companionsView,
  goalsView,
  lockedDoorView,
  previewSleep,
  readingsView,
  type Action,
  type Contestant,
  type ContestantId,
  type GameState,
  type Grave,
  type Position,
} from '../sim/index.ts';
import { bagEntries, plainItems, medicinesIn } from './bag.ts';
import { attackQuestion, companyEntries } from './betrayal.ts';
import type { Clicks } from './clicks.ts';
import type { Risk } from './danger.ts';
import { keysFor } from './controls.ts';
import { drawDialog, type DialogLine } from './dialog.ts';
import { drawText } from './font.ts';
import { textWidth, wrapText } from './glyphs.ts';
import { nextTile } from './directions.ts';
import type { EncounterMenu } from './encounterMenu.ts';
import { drawEncounter } from './encounterScreen.ts';
import { drawFlagBox, drawToast } from './flagBox.ts';
import { drawBox, drawFrame, drawGlass } from './frame.ts';
import type { GoalMenu } from './goalMenu.ts';
import { drawGoals } from './goalScreen.ts';
import type { Ground } from './ground.ts';
import { drawGroup } from './groupTable.ts';
import { drawClickable, drawHints, WHOLE_SCREEN } from './hints.ts';
import { isWarned } from './hunters.ts';
import { drawIslandMap } from './islandMap.ts';
import { drawLook, type LookMenu } from './lookScreen.ts';
import type { NoteDraft } from './noteEditor.ts';
import { drawIcon, ICON_NAMES, ICON_SIZE } from './noteIcons.ts';
import { NOTE_ICONS, type MapNotes } from './notes.ts';
import type { ReadingMenu } from './reading.ts';
import { drawReading } from './readingScreen.ts';
import { sleepersQuestion } from './sleepers.ts';
import { dangerLabels, GO_ON, QUESTION_HINTS, wasteLabels, type QuestionChoice } from './question.ts';
import { drawResume, type ResumeMenu } from './resumeScreen.ts';
import {
  drawAnnouncement,
  drawEnd,
  drawOpening,
  type AnnouncementMenu,
  type EndMenu,
  type OpeningMenu,
} from './storyScreens.ts';
import { HINT_Y, mapLayout, SCREEN } from './screen.ts';
import type { ScenarioTag } from './scenarioMenu.ts';
import { drawScenarioTag } from './scenarioScreen.ts';
import { lockedDoorLines, type LockedDoorMenu } from './lockedDoor.ts';
import type { CollarMenu } from './collar.ts';
import { drawCollar } from './collarScreen.ts';
import { boatLines, type BoatMenu } from './boat.ts';
import { harbourHelp } from './harbour.ts';
import { drawPlaceScreen, type PlaceModel } from './placeScreen.ts';
import { AROUND_KEY } from './placeMode.ts';
import { drawWalkScreen, type WalkModel } from './walkScreen.ts';
import { drawStrip } from './strip.ts';
import { LEFT, LINE, TEXT_WIDTH, textLines, UI } from './style.ts';
import { formatDuration, formatTime, listItems, quadrantName } from './text.ts';
import { describeSleepAhead } from './sleepText.ts';
import { describeWaste, type Waste } from './waste.ts';

type Context = CanvasRenderingContext2D;

export type Menu =
  | { type: 'help' }
  | { type: 'sleep'; hours: number }
  /** `choice` is among the kinds of medicine in it. */
  | { type: 'bag'; choice: number }
  | QuestionMenu
  | SleepersMenu
  | EncounterMenu
  /** The player noticed someone. */
  | { type: 'sighting'; lines: readonly string[] }
  /** Something happened to a companion, or about a goal. `isAlarm` if it may be a warning. */
  | { type: 'news'; title: string; lines: readonly string[]; isAlarm?: boolean }
  | AttackMenu
  | GoalMenu
  | ReadingMenu
  | CompanyMenu
  | LockedDoorMenu
  | CollarMenu
  | BoatMenu
  | MapMenu
  | LookMenu
  | OpeningMenu
  | AnnouncementMenu
  | EndMenu
  | ResumeMenu
  /** `back` is the map if it was open, to return to it. */
  | { type: 'note'; draft: NoteDraft; back: MapMenu | null };

/** Asking what to do about companions who sleep, before a step takes the player away. */
export interface SleepersMenu {
  type: 'sleepers';
  action: Action;
  sleepers: readonly ContestantId[];
  choice: number;
}

export type QuestionMenu =
  /** Asking whether to go through with something that would kill the player. `back` is an encounter it came up in. */
  | { type: 'danger'; action: Action; risk: Risk; choice: QuestionChoice; back: EncounterMenu | null }
  /** Asking whether to spend time on something that would do nothing. */
  | { type: 'waste'; action: Action; waste: Waste; choice: QuestionChoice };

/** What to do with whoever is beside the player. */
export interface CompanyMenu {
  type: 'company';
  /** Index into `companyEntries`. */
  choice: number;
}

/** Asking whether to turn on a companion, and with what. */
export interface AttackMenu {
  type: 'attack';
  companion: ContestantId;
  /** Index into the options of `attackQuestion`. Going back is first. */
  choice: number;
}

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
  /** The large place the player is walking through, or null. */
  walk: WalkModel | null;
  menu: Menu | null;
  ground: Ground;
  notes: MapNotes;
  /** The graves the player remembers. */
  graves: readonly Grave[];
  /** Alternates, for anything that flashes. */
  blink: boolean;
  /** The comment being typed for a flag, or null. */
  flagging: string | null;
  /** A short notice, or null. */
  toast: string | null;
  /** Whether recordings are written to files by themselves, so that there is no need to save one. */
  writesFiles: boolean;
  isMuted: boolean;
  /** Null in an ordinary game. */
  scenario: ScenarioTag | null;
}

/** Draw everything over the world, and note what can be clicked. */
export function drawHud(context: Context, clicks: Clicks, model: HudModel): void {
  clicks.clear();
  context.clearRect(0, 0, SCREEN.width, SCREEN.height);
  drawScreen(context, clicks, model);
  // While a note is typed, a letter is part of the text.
  if (model.scenario) drawScenarioTag(context, clicks, model.scenario, model.menu?.type !== 'note');
  if (model.flagging !== null) drawFlagBox(context, clicks, model.flagging, model.blink);
  if (model.toast !== null) drawToast(context, model.toast);
}

function drawScreen(context: Context, clicks: Clicks, model: HudModel): void {
  const { state, player, message, menu, place, walk, blink } = model;
  switch (menu?.type) {
    case 'look':
      return drawLook(context, clicks, state, player, menu, message, blink);
    case 'opening':
      return drawOpening(context, clicks, menu);
    case 'announcement':
      return drawAnnouncement(context, clicks, menu);
    case 'end':
      return drawEnd(context, clicks, state, player, menu);
    case 'encounter':
      return drawEncounter(context, clicks, state, player, menu, blink);
    case 'goal-list':
      return drawGoals(context, clicks, state, menu);
    case 'resume':
      return drawResume(context, clicks, menu, !model.writesFiles);
  }
  const map = menu?.type === 'note' ? menu.back : menu?.type === 'map' ? menu : null;
  if (menu?.type === 'danger' && menu.back) {
    drawEncounter(context, clicks, state, player, menu.back, blink);
  } else if (map) {
    drawIslandMap(context, clicks, { ...model, cursor: map.cursor });
  } else if (place) {
    drawPlaceScreen(context, clicks, state, player, place, message, blink);
  } else if (walk) {
    drawWalkScreen(context, clicks, state, player, walk, message, blink);
  } else {
    drawMap(context, clicks, model);
  }
  if (menu?.type === 'note') drawNoteEditor(context, clicks, menu.draft, blink);
  if (menu?.type === 'help') drawHelp(context, clicks, model);
  if (menu?.type === 'sleep') drawSleep(context, clicks, state, player, menu.hours);
  if (menu?.type === 'danger') drawDanger(context, clicks, player, menu);
  if (menu?.type === 'waste') drawWaste(context, clicks, state, player, menu);
  if (menu?.type === 'sleepers') drawSleepers(context, clicks, state, menu);
  if (menu?.type === 'sighting') drawSighting(context, clicks, menu.lines);
  if (menu?.type === 'news') drawNews(context, clicks, menu);
  if (menu?.type === 'attack') drawAttack(context, clicks, state, menu);
  if (menu?.type === 'company') drawCompany(context, clicks, state, menu);
  if (menu?.type === 'bag') drawBag(context, clicks, state, menu.choice);
  if (menu?.type === 'locked-door') drawLockedDoor(context, clicks, state, menu);
  if (menu?.type === 'collar') drawCollar(context, clicks, state, menu);
  if (menu?.type === 'boat') drawDialog(context, clicks, boatLines(state, menu));
  if (menu?.type === 'reading') drawReading(context, clicks, menu);
}

/** Everything around and over the world view. */
function drawMap(context: Context, clicks: Clicks, { state, player, message, blink, isMuted }: HudModel): void {
  const layout = mapLayout(companionsView(state).length);
  drawFrame(context, layout);
  drawStrip(context, state, player);
  drawGroup(context, clicks, state, { contestant: player, canTalk: true }, blink);
  drawKeys(context, clicks, HINT_Y, isMuted, keysFor(isWarned(state) || goalsView(state).some(({ status }) => status === 'open'), readingsView(state).length > 0));
  if (message.length === 0) return;
  // Only up for a moment, so it goes over the picture, right above where a place has its text.
  const { left, top, width, height } = layout.picture;
  const tall = message.length * LINE + 3;
  const y = top + height - tall;
  drawGlass(context, { left, top: y, width, height: tall });
  message.forEach((line, i) => drawText(context, line, LEFT, y + 2 + i * LINE, UI.white));
}

/** Lines of message that fit on the screen at once. */
export const linesShown = (isInPlace: boolean, companions: number): number => (isInPlace ? textLines(companions) : 2);
export const MESSAGE_WIDTH = TEXT_WIDTH;

const NOTE = ['..####.', '..#..#.', '..#..#.', '..#..#.', '###.###', '###.###'];

/** There is only room for a picture of what V does. It is dark while the music is off. */
function drawKeys(context: Context, clicks: Clicks, y: number, isMuted: boolean, keys: ReturnType<typeof keysFor>): void {
  let x = LEFT;
  for (const [key, use] of keys) {
    const click = { type: 'press', key } as const;
    x = drawClickable(context, clicks, key, x, y, UI.white, click) + 3;
    x = drawClickable(context, clicks, use, x, y, UI.grey, click) + 4;
  }
  const click = { type: 'press', key: 'V' } as const;
  x = drawClickable(context, clicks, 'V', x, y, UI.white, click) + 3;
  clicks.add({ left: x - 2, top: y - 2, width: 11, height: LINE }, click);
  context.fillStyle = isMuted ? UI.empty : UI.grey;
  NOTE.forEach((row, down) => {
    [...row].forEach((dot, across) => {
      if (dot === '#') context.fillRect(x + across, y + down, 1, 1);
    });
  });
}

function drawHelp(context: Context, clicks: Clicks, { state, player, place, walk, writesFiles, isMuted }: HudModel): void {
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
    ...(place?.around ? ([[AROUND_KEY, 'Search all', formatDuration(place.around.longest)]] as const) : []),
  ];
  // Too short to say in minutes.
  const stepTime = `${actionCost(player, { type: 'step', way: 'forward' })} s`;
  const walking: readonly Line[] = [
    ['Up, down', 'Step on or back', stepTime],
    ['Left, right', 'Turn', 'no time'],
    ['Q, E', 'Step aside', stepTime],
    ['Enter', 'Search', cost({ type: 'inspect', thing: 0 })],
    ['Tab', 'Show the plan', 'no time'],
  ];
  const lines: readonly Line[] = [
    ...(walk ? walking : place ? inside : outside),
    ...harbourHelp(state, player),
    ['R', 'Rest', cost({ type: 'rest' })],
    ['T', 'Sleep', 'you choose'],
    ['C', 'Eat', cost({ type: 'eat' })],
    ['B', medicinesIn(player).length > 0 ? 'Bag, and medicine' : 'Look in your bag', 'no time'],
    ['M', 'Look at the map', 'no time'],
    ['N', 'Write a note', 'no time'],
    ['J', 'Goals, killers, reading', 'no time'],
    ...(companionsView(state).length > 0 ? ([['G', 'Turn to your group', 'no time']] as const) : []),
    ['P or F2', 'Flag this moment', 'no time'],
    ['V', isMuted ? 'Turn the music on' : 'Turn the music off', 'no time'],
    ...(writesFiles ? [] : ([['X', 'Save run to a file', 'no time']] as const)),
    ['H', 'Close this', ''],
  ];
  // Closer together if there are too many for the screen.
  const spacing = Math.min(LINE, Math.floor((SCREEN.height - 24) / (lines.length + 1)));
  const height = 20 + (lines.length + 1) * spacing;
  const box = { left: 20, top: Math.round((SCREEN.height - height) / 2), width: 216, height };
  clicks.clear();
  clicks.add(WHOLE_SCREEN, { type: 'press', key: 'Esc' });
  drawBox(context, box);
  let y = box.top + 9;
  for (const [keys, use, time] of lines) {
    if (keys === 'X') {
      clicks.add({ left: box.left, top: y - 2, width: box.width, height: spacing }, { type: 'press', key: 'X' });
    }
    drawText(context, keys, box.left + 10, y, UI.white);
    drawText(context, use, box.left + 84, y, UI.grey);
    drawText(context, time, box.left + box.width - 10 - textWidth(time), y, UI.grey);
    y += spacing;
  }
  y += 6;
  drawText(context, 'Island', box.left + 10, y, UI.grey);
  drawText(context, `?seed=${state.seed}`, box.left + 84, y, UI.white);
}

function drawNoteEditor(context: Context, clicks: Clicks, { place, icon, text }: NoteDraft, blink: boolean): void {
  const box = { left: 28, top: 62, width: 200, height: 80 };
  const left = box.left + 10;
  clicks.clear();
  drawBox(context, box);
  let y = box.top + 9;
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
    drawIcon(context, choice, x, y, isChosen ? UI.black : UI.grey, isChosen ? UI.white : undefined);
  });
  drawText(context, ICON_NAMES[icon], left + 4 + NOTE_ICONS.length * 16, y, UI.white);

  y += 16;
  const end = drawText(context, text, left, y, UI.white);
  context.fillStyle = UI.white;
  if (blink) context.fillRect(end, y + 7, 4, 1);

  y += 13;
  drawText(context, 'Type a short note. Left, right: picture', left, y, UI.grey);
  drawHints(context, clicks, 'Enter to keep it, Esc to leave it', left, y + LINE - 1, UI.grey);
}

const white = (text: string): DialogLine => ({ text, colour: UI.white });
const grey = (text: string): DialogLine => ({ text, colour: UI.grey });

type QuestionOf<T extends QuestionMenu['type']> = Extract<QuestionMenu, { type: T }>;

/** The two answers, with room around them, and the keys. `alarm` is the colour of going on once it is chosen. */
const answers = (labels: readonly string[], choice: number, alarm: string): DialogLine[] => [
  white(''),
  ...labels.map((text, i) => {
    const isChosen = i === choice;
    return { text, colour: !isChosen ? UI.grey : i === GO_ON ? alarm : UI.white, option: { index: i, isChosen } };
  }),
  white(''),
  grey(QUESTION_HINTS),
];

function drawDanger(context: Context, clicks: Clicks, player: Contestant, { action, risk, choice }: QuestionOf<'danger'>): void {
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
    ...answers(dangerLabels(action, risk), choice, UI.red),
  ]);
}

function drawWaste(context: Context, clicks: Clicks, state: GameState, player: Contestant, { action, waste, choice }: QuestionOf<'waste'>): void {
  const colour = waste === 'starve-to-death' ? UI.red : waste === 'starving-asleep' ? UI.amber : UI.white;
  drawDialog(context, clicks, [
    ...describeWaste(waste, player, state).map((text) => ({ text, colour })),
    ...answers(wasteLabels(action, waste), choice, colour),
  ]);
}

function drawSleepers(context: Context, clicks: Clicks, state: GameState, { sleepers, choice }: SleepersMenu): void {
  const { title, labels } = sleepersQuestion(state, sleepers);
  drawDialog(context, clicks, [...wrapText(title, TEXT_WIDTH).map(white), ...answers(labels, choice, UI.white)]);
}

function drawSighting(context: Context, clicks: Clicks, [seen = '', ...rest]: readonly string[]): void {
  drawDialog(context, clicks, [{ text: seen, colour: UI.amber }, ...rest.map(white), grey('Enter to go on')]);
  clicks.add(WHOLE_SCREEN, { type: 'press', key: 'Enter' });
}

function drawNews(context: Context, clicks: Clicks, { title, lines, isAlarm = false }: Extract<Menu, { type: 'news' }>): void {
  const colour = isAlarm ? UI.red : UI.amber;
  drawDialog(context, clicks, [
    isAlarm ? { text: title, colour } : grey(title),
    ...lines.map((text) => (isAlarm ? white(text) : { text, colour })),
    grey('Enter to go on'),
  ]);
  clicks.add(WHOLE_SCREEN, { type: 'press', key: 'Enter' });
}

function drawCompany(context: Context, clicks: Clicks, state: GameState, { choice }: CompanyMenu): void {
  const entries = companyEntries(state);
  const box = { left: 48, top: 60, width: 160, height: 30 + (entries.length + 1) * LINE };
  const left = box.left + 12;
  clicks.clear();
  drawBox(context, box);
  drawText(context, 'Your group', left, box.top + 9, UI.grey);
  entries.forEach(({ label }, i) => {
    const y = box.top + 12 + (i + 1) * LINE;
    const isChosen = i === choice;
    clicks.add({ left: box.left, top: y - 2, width: box.width, height: LINE }, { type: 'choose', choice: i });
    if (isChosen) drawText(context, '>', left, y, UI.amber);
    drawText(context, label, left + 10, y, isChosen ? UI.white : UI.grey);
  });
  drawHints(context, clicks, 'Enter: choose, Esc to go on', left, box.top + box.height - 14, UI.grey);
}

const FORECAST_COLOURS = { plain: UI.grey, warning: UI.amber, alarm: UI.red } as const;

function drawSleep(context: Context, clicks: Clicks, state: GameState, player: Contestant, hours: number): void {
  const wakeTime = state.time + actionCost(player, { type: 'sleep', hours });
  const choice = `<  ${hours} ${hours === 1 ? 'hour' : 'hours'}  >`;
  drawDialog(context, clicks, [
    grey('Sleep for how long?'),
    { ...white(choice), sides: ['Left', 'Right'] },
    grey(`You would wake around ${formatTime(wakeTime)}`),
    ...describeSleepAhead(previewSleep(player, state.time, hours)).map(({ text, tone }) => ({ text, colour: FORECAST_COLOURS[tone] })),
    grey('Enter to sleep, Esc to stay up'),
  ]);
}

function drawAttack(context: Context, clicks: Clicks, state: GameState, { companion, choice }: AttackMenu): void {
  const question = attackQuestion(state, companion);
  if (!question) return;
  const [asked = '', ...facts] = question.lines;
  drawDialog(context, clicks, [
    { text: asked, colour: UI.amber },
    ...facts.map(white),
    white(''),
    ...question.options.map(({ label }, i) => {
      const isChosen = i === choice;
      return { text: label, colour: !isChosen ? UI.grey : i === 0 ? UI.white : UI.red, option: { index: i, isChosen } };
    }),
    white(''),
    grey(QUESTION_HINTS),
  ]);
}

function drawLockedDoor(context: Context, clicks: Clicks, state: GameState, { choice }: LockedDoorMenu): void {
  const view = lockedDoorView(state);
  if (view) drawDialog(context, clicks, lockedDoorLines(view, choice));
}

function drawBag(context: Context, clicks: Clicks, state: GameState, choice: number): void {
  const player = state.contestants[state.playerId] as Contestant;
  const medicines = medicinesIn(player);
  const { health, maxHealth, items } = player;
  const others = listItems(plainItems(player));
  const isHurt = health < maxHealth;
  const entries = bagEntries(state);
  const canUse = entries.some(({ isUsable }) => isUsable);
  drawDialog(context, clicks, [
    grey('Your bag'),
    ...(items.length > 0 ? others.map(white) : [white('Empty')]),
    ...entries.map(({ label, isUsable }, index): DialogLine => ({
      text: label,
      colour: isUsable && index === choice ? UI.white : UI.grey,
      option: { index, isChosen: index === choice },
    })),
    ...(medicines.length > 0
      ? [{ text: isHurt ? `Your health: ${health} of ${maxHealth}` : 'You are not hurt.', colour: isHurt ? UI.amber : UI.grey }]
      : []),
    grey(canUse ? 'Enter: do it   B: close' : 'B to close'),
  ]);
  if (entries.length === 0) clicks.add(WHOLE_SCREEN, { type: 'press', key: 'B' });
}
