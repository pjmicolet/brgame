import { actionCost, type Action, type Contestant, type GameState, type Scene } from '../sim/index.ts';
import type { Clicks } from './clicks.ts';
import { WAY_OUT } from './doors.ts';
import { drawText } from './font.ts';
import { drawFrame } from './frame.ts';
import { textWidth } from './glyphs.ts';
import { drawGroup, drawLines, TEXT_TOP } from './groupTable.ts';
import { drawHints } from './hints.ts';
import { INDENT, layoutWays } from './doorLayout.ts';
import type { OnTheRun } from './onTheRun.ts';
import { EXIT_SIGN, type Choice, type PlacedWay } from './placeMode.ts';
import { sceneName } from './placeText.ts';
import { HINT_Y, TEXT_PANEL, WINDOW } from './screen.ts';
import { drawStrip } from './strip.ts';
import { LEFT, LINE, PANEL, UI } from './style.ts';
import { formatDuration } from './text.ts';

type Context = CanvasRenderingContext2D;

export interface PlaceModel {
  scene: Scene;
  /** What is pointed at. Null for nothing, or while the player is busy. */
  choice: Choice | null;
  /** The ways out, with their names. */
  ways: readonly PlacedWay[];
  /** Null unless the player is running from someone. */
  run: OnTheRun | null;
}

const LABEL_HEIGHT = 12;

/** Everything around and over a place. The place itself is under it. */
export function drawPlaceScreen(
  context: Context,
  clicks: Clicks,
  state: GameState,
  player: Contestant,
  { scene, choice, ways, run }: PlaceModel,
  message: readonly string[],
  blink: boolean,
): void {
  drawFrame(context, { picture: WINDOW, panel: TEXT_PANEL });
  const ceiling = drawStrip(context, state, player, { about: sceneName(scene), taken: EXIT_SIGN.width });

  if (scene.canLeave) drawExitSign(context, choice?.action.type === 'leave');
  drawBackMark(context, ways);
  if (run) drawTag(context, 'Running');

  if (choice) drawLabel(context, player, choice, ceiling);
  const hint = `${run ? 'Tab: next door   Enter: run' : 'Enter: use   Tab: next'}   ${scene.canLeave ? 'Esc: way out   ' : ''}H: help`;
  drawLines(context, message.map((text) => ({ text, colour: run?.isHeard ? UI.amber : UI.white })));
  drawGroup(context, clicks, state, { contestant: player, canTalk: true }, blink);
  drawHints(context, clicks, hint, LEFT, HINT_Y, UI.grey);
}

function drawExitSign(context: Context, isLit: boolean): void {
  const [left, top] = [WINDOW.left + EXIT_SIGN.left, WINDOW.top + EXIT_SIGN.top];
  context.fillStyle = isLit ? UI.amber : PANEL.label;
  context.fillRect(left, top, EXIT_SIGN.width, EXIT_SIGN.height);
  drawText(context, WAY_OUT, left + Math.floor((EXIT_SIGN.width - textWidth(WAY_OUT)) / 2), top + 3, isLit ? UI.black : UI.amber);
}

const BACK_MARK = ['..#....', '.##....', '######.', '.##..##', '..#...#', '.....##', '..####.'];

/** An arrow turning back, on the door the player came in by. */
function drawBackMark(context: Context, ways: readonly PlacedWay[]): void {
  const back = ways.find(({ isBack }) => isBack);
  if (!back) return;
  const [x, y] = [WINDOW.left + back.mark.point.x - 3, WINDOW.top + back.mark.point.y - 3];
  context.fillStyle = UI.black;
  context.fillRect(x - 2, y - 2, 11, 11);
  context.fillStyle = UI.amber;
  BACK_MARK.forEach((row, down) => [...row].forEach((dot, across) => dot === '#' && context.fillRect(x + across, y + down, 1, 1)));
}

/** What the player is in the middle of, in the bottom left corner of the picture. */
function drawTag(context: Context, text: string): void {
  const box = { left: WINDOW.left, top: WINDOW.top + WINDOW.height - LABEL_HEIGHT, width: textWidth(text) + 8, height: LABEL_HEIGHT };
  context.fillStyle = UI.amber;
  context.fillRect(box.left, box.top, box.width, box.height);
  drawText(context, text, box.left + 4, box.top + 2, UI.black);
}

/**
 * Choosing a door to run through: the ways out in the panel, and the one that is selected in the picture as well.
 * The room itself is under it, with that door outlined.
 */
export function drawDoorChoice(
  context: Context,
  clicks: Clicks,
  state: GameState,
  player: Contestant,
  ways: readonly PlacedWay[],
  choice: number | null,
  action: Action,
): void {
  const canLeave = ways.some(({ to }) => to === 'outside');
  const about = action.type === 'flee' ? 'Run where?' : 'Slip away where?';
  const ceiling = drawStrip(context, state, player, { about, taken: canLeave ? EXIT_SIGN.width : 0 });
  const selected = choice === null ? null : ways[choice];
  if (canLeave) drawExitSign(context, selected?.to === 'outside');
  drawBackMark(context, ways);
  ways.forEach(({ box }, index) =>
    clicks.add({ ...box, left: WINDOW.left + box.left, top: WINDOW.top + box.top }, { type: 'choose', choice: index }),
  );
  if (selected) drawLabel(context, player, { label: selected.name, action, mark: selected.mark }, ceiling);
  layoutWays(ways).forEach(({ x, y: down, width }, index) => {
    const y = TEXT_TOP + down;
    const isChosen = index === choice;
    clicks.add({ left: x, top: y - 2, width, height: LINE }, { type: 'choose', choice: index });
    if (isChosen) drawText(context, '>', x, y, UI.amber);
    drawText(context, (ways[index] as PlacedWay).name, x + INDENT, y, isChosen || choice === null ? UI.white : UI.grey);
  });
}

/** The name of what is pointed at and the time it takes, just above it. */
function drawLabel(context: Context, player: Contestant, { label, action, mark }: Choice, ceiling: number): void {
  const cost = formatDuration(actionCost(player, action));
  const width = textWidth(label) + textWidth(cost) + 14;
  const { left, top } = WINDOW;
  const x = left + clamp(Math.round(mark.point.x - width / 2), 1, WINDOW.width - width - 1);
  const y = clamp(top + mark.top - LABEL_HEIGHT - 2, ceiling + 1, top + WINDOW.height - LABEL_HEIGHT - 1);
  context.fillStyle = PANEL.label;
  context.fillRect(x, y, width, LABEL_HEIGHT);
  const end = drawText(context, label, x + 4, y + 2, UI.white);
  drawText(context, cost, end + 5, y + 2, UI.amber);
}

const clamp = (value: number, least: number, most: number): number =>
  Math.min(most, Math.max(least, value));

const ARROW = [
  'k.......',
  'kk......',
  'kwk.....',
  'kwwk....',
  'kwwwk...',
  'kwwwwk..',
  'kwwwwwk.',
  'kwwwkkkk',
  'kwkwk...',
  'kk.kwk..',
  '...kk...',
];
const BUSY = [
  'kkkkkkk.',
  '.kwwwk..',
  '.kwwwk..',
  '..kwk...',
  '...k....',
  '..kwk...',
  '.kw.wk..',
  '.kwwwk..',
  'kkkkkkk.',
  '........',
  '........',
];
export const POINTER_SIZE = { width: 8, height: 11 } as const;

export function drawPointer(context: Context, isBusy: boolean): void {
  context.clearRect(0, 0, POINTER_SIZE.width, POINTER_SIZE.height);
  (isBusy ? BUSY : ARROW).forEach((row, y) => {
    [...row].forEach((dot, x) => {
      if (dot === '.') return;
      context.fillStyle = dot === 'k' ? UI.black : UI.white;
      context.fillRect(x, y, 1, 1);
    });
  });
}
