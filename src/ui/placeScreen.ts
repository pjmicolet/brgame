import { actionCost, type Contestant, type GameState, type Scene, type SearchAroundView } from '../sim/index.ts';
import type { Clicks } from './clicks.ts';
import type { Mark } from './placeView.ts';
import { WAY_OUT } from './doors.ts';
import { drawText } from './font.ts';
import { drawFrame } from './frame.ts';
import { textWidth } from './glyphs.ts';
import { drawGroup, drawLines } from './groupTable.ts';
import { drawHints } from './hints.ts';
import { AROUND_KEY, aroundSign, EXIT_SIGN, type Choice } from './placeMode.ts';
import { sceneName } from './placeText.ts';
import { HINT_Y, TEXT_PANEL, WINDOW } from './screen.ts';
import { drawStrip } from './strip.ts';
import { LEFT, PANEL, UI } from './style.ts';
import { formatDuration } from './text.ts';

type Context = CanvasRenderingContext2D;

export interface PlaceModel {
  scene: Scene;
  /** What is pointed at. Null for nothing, or while the player is busy. */
  choice: Choice | null;
  /** On the door the player came in by. */
  back: Mark | null;
  /** What can be searched in one go, if it is worth offering. */
  around: SearchAroundView | null;
}

const LABEL_HEIGHT = 12;

/** Everything around and over a place. The place itself is under it. */
export function drawPlaceScreen(
  context: Context,
  clicks: Clicks,
  state: GameState,
  player: Contestant,
  { scene, choice, back, around }: PlaceModel,
  message: readonly string[],
  blink: boolean,
): void {
  drawFrame(context, { picture: WINDOW, panel: TEXT_PANEL });
  const ceiling = drawStrip(context, state, player, { about: sceneName(scene), taken: EXIT_SIGN.width });

  if (scene.canLeave) drawExitSign(context, choice?.action.type === 'leave');
  if (back) drawBackMark(context, back);

  const isAroundChosen = choice?.action.type === 'search-around';
  if (around) drawAroundSign(context, around, isAroundChosen);
  if (choice && !isAroundChosen) drawLabel(context, player, choice, ceiling);
  const hint = `Enter: use   Tab: next   ${scene.canLeave ? 'Esc: out   ' : ''}B: bag   H: help`;
  drawLines(context, message);
  drawGroup(context, clicks, state, { contestant: player, canTalk: true }, blink);
  drawHints(context, clicks, hint, LEFT, HINT_Y, UI.grey);
}

function drawExitSign(context: Context, isLit: boolean): void {
  const [left, top] = [WINDOW.left + EXIT_SIGN.left, WINDOW.top + EXIT_SIGN.top];
  context.fillStyle = isLit ? UI.amber : PANEL.label;
  context.fillRect(left, top, EXIT_SIGN.width, EXIT_SIGN.height);
  drawText(context, WAY_OUT, left + Math.floor((EXIT_SIGN.width - textWidth(WAY_OUT)) / 2), top + 3, isLit ? UI.black : UI.amber);
}

/** It says its key and the longest it takes, so it needs no label when pointed at. */
function drawAroundSign(context: Context, around: SearchAroundView, isLit: boolean): void {
  const { text, time, box } = aroundSign(around);
  const [left, top] = [WINDOW.left + box.left, WINDOW.top + box.top];
  context.fillStyle = isLit ? UI.amber : PANEL.label;
  context.fillRect(left, top, box.width, box.height);
  const afterKey = drawText(context, AROUND_KEY, left + 4, top + 2, isLit ? UI.black : UI.amber);
  const end = drawText(context, text, afterKey + 6, top + 2, isLit ? UI.black : UI.white);
  drawText(context, time, end + 6, top + 2, isLit ? UI.black : UI.amber);
}

const BACK_MARK = ['..#....', '.##....', '######.', '.##..##', '..#...#', '.....##', '..####.'];

/** An arrow turning back, on the door the player came in by. */
function drawBackMark(context: Context, { point }: Mark): void {
  const [x, y] = [WINDOW.left + point.x - 3, WINDOW.top + point.y - 3];
  context.fillStyle = UI.black;
  context.fillRect(x - 2, y - 2, 11, 11);
  context.fillStyle = UI.amber;
  BACK_MARK.forEach((row, down) => [...row].forEach((dot, across) => dot === '#' && context.fillRect(x + across, y + down, 1, 1)));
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
