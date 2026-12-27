import { actionCost, type Contestant, type GameState, type Scene } from '../sim/index.ts';
import { UI } from './box.ts';
import type { Clicks } from './clicks.ts';
import { zoneStatus } from './danger.ts';
import { drawText } from './font.ts';
import { drawFrame, drawGroup, PANEL } from './frame.ts';
import { textWidth } from './glyphs.ts';
import { EXIT_SIGN, type Choice } from './placeMode.ts';
import { sceneName } from './placeText.ts';
import { WINDOW } from './screen.ts';
import { clockLine, formatDuration, quadrantName, ZONE_WARNINGS } from './text.ts';

type Context = CanvasRenderingContext2D;

export interface PlaceModel {
  scene: Scene;
  /** What is pointed at. Null for nothing, or while the player is busy. */
  choice: Choice | null;
}

const LABEL_HEIGHT = 12;

/** Everything around and over a place. The place itself is under it. */
export function drawPlaceScreen(
  context: Context,
  clicks: Clicks,
  state: GameState,
  player: Contestant,
  { scene, choice }: PlaceModel,
  message: readonly string[],
): void {
  drawFrame(context);
  const { left, top, width } = WINDOW;
  context.fillStyle = PANEL;
  context.fillRect(left, top, width - EXIT_SIGN.width, EXIT_SIGN.height);
  const x = drawText(context, clockLine(state.time), left + 4, top + 3, UI.white) + 8;
  drawText(context, `${quadrantName(player.position)}  ${sceneName(scene)}`, x, top + 3, UI.white);

  const isLeaving = choice?.action.type === 'leave';
  context.fillStyle = isLeaving ? UI.amber : UI.black;
  context.fillRect(left + EXIT_SIGN.left, top + EXIT_SIGN.top, EXIT_SIGN.width, EXIT_SIGN.height);
  const sign = 'Way out';
  const signLeft = left + EXIT_SIGN.left + Math.floor((EXIT_SIGN.width - textWidth(sign)) / 2);
  drawText(context, sign, signLeft, top + 3, isLeaving ? UI.black : UI.amber);

  const warning = ZONE_WARNINGS[zoneStatus(state, player.position)];
  if (warning) {
    context.fillStyle = UI.amber;
    context.fillRect(left, top + EXIT_SIGN.height, textWidth(warning) + 8, 11);
    drawText(context, warning, left + 4, top + EXIT_SIGN.height + 2, UI.black);
  }

  if (choice) drawLabel(context, player, choice);
  const hint = 'Enter: use   Tab: next   Esc: way out   H: help';
  drawGroup(context, clicks, state, [{ name: 'You', contestant: player }], message, hint);
}

/** The name of what is pointed at and the time it takes, just above it. */
function drawLabel(context: Context, player: Contestant, { label, action, mark }: Choice): void {
  const cost = formatDuration(actionCost(player, action));
  const width = textWidth(label) + textWidth(cost) + 14;
  const { left, top } = WINDOW;
  const x = left + clamp(Math.round(mark.point.x - width / 2), 1, WINDOW.width - width - 1);
  const y = top + clamp(mark.top - LABEL_HEIGHT - 2, EXIT_SIGN.height + 1, WINDOW.height - LABEL_HEIGHT - 1);
  context.fillStyle = UI.black;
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
