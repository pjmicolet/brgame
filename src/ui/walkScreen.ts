import {
  goalsView,
  harbourView,
  isSameSpot,
  readingsView,
  spotKey,
  type Contestant,
  type GameState,
  type WalkView,
} from '../sim/index.ts';
import type { Clicks } from './clicks.ts';
import { walkHints } from './controls.ts';
import { artFor, buildingFor, nameOfRoom } from './crawl/art.ts';
import { drawFloorMap, planSize } from './crawl/floorMap.ts';
import { drawText } from './font.ts';
import { drawFrame } from './frame.ts';
import { textWidth } from './glyphs.ts';
import { drawGroup, drawLines } from './groupTable.ts';
import { drawHints } from './hints.ts';
import { harbourLines, soldierMarks, type HarbourLine } from './harbour.ts';
import type { OnTheRun } from './onTheRun.ts';
import { HINT_Y, STRIP_HEIGHT, TEXT_PANEL, WINDOW } from './screen.ts';
import { drawStrip } from './strip.ts';
import { LEFT, PANEL, UI } from './style.ts';
import { describeAhead } from './thingLabel.ts';

/** Around and over the picture while the player walks through a large place. The picture itself is under it. */

type Context = CanvasRenderingContext2D;

export interface WalkModel {
  view: WalkView;
  /** Tiles the player has seen. */
  seen: ReadonlySet<string>;
  showsPlan: boolean;
  /** Null unless the player is running from someone. */
  run: OnTheRun | null;
  /** While someone who has just turned up is in the picture, the player's health from before anything they did. */
  healthBefore: number | null;
  /** Whether the message tells of someone breaking in. */
  isHeard: boolean;
}

const LABEL_HEIGHT = 12;

export function drawWalkScreen(
  context: Context,
  clicks: Clicks,
  state: GameState,
  player: Contestant,
  { view, seen, showsPlan, run, healthBefore, isHeard }: WalkModel,
  message: readonly string[],
  blink: boolean,
): void {
  const building = buildingFor(view.floorPlan);
  const { stance } = view;
  drawFrame(context, { picture: WINDOW, panel: TEXT_PANEL });
  const compass = stance.facing.charAt(0).toUpperCase() + stance.facing.slice(1);
  const isAlarm = harbourView(state)?.isAlarm ?? false;
  const ceiling = drawStrip(context, state, player, { about: nameOfRoom(building.roomAt(stance) ?? ''), end: compass, isAlarm });

  if (showsPlan) {
    const { width, height } = planSize(building);
    const box = { left: WINDOW.left + WINDOW.width - width, top: WINDOW.top + STRIP_HEIGHT, width, height };
    // The player came in by the entrance, so that one is known. Any other way out has to be seen.
    const known = view.exits.filter((exit) => isSameSpot(exit, view.floorPlan.start) || seen.has(spotKey(exit)));
    drawFloorMap(context, box, building, seen, stance, known, view.lockedDoors, soldierMarks(state));
  }

  // Someone who has just turned up is all there is to look at.
  const isFree = healthBefore === null;
  const ahead = isFree ? describeAhead(view, player) : null;
  const isLockedAhead = ahead !== null && isFacingLocked(view);
  if (ahead) {
    const top = Math.max(ceiling, WINDOW.top + WINDOW.height - LABEL_HEIGHT);
    drawLabel(context, ahead, WINDOW.left, top, PANEL.label, UI.white);
    // The label can be clicked like the key it names.
    if (isLockedAhead) clicks.add({ left: WINDOW.left, top, width: labelWidth(ahead), height: LABEL_HEIGHT }, { type: 'press', key: 'Enter' });
  }
  if (run) {
    const text = 'Running';
    drawLabel(context, { text, note: '' }, WINDOW.left + WINDOW.width - textWidth(text) - 8, WINDOW.top + WINDOW.height - LABEL_HEIGHT, UI.amber, UI.black);
  }

  if (isFree) drawHarbourLines(context, clicks, harbourLines(state, player), ceiling);

  drawLines(context, message.map((text) => ({ text, colour: run?.isHeard || isHeard ? UI.amber : UI.white })));
  drawGroup(context, clicks, state, { contestant: { ...player, health: healthBefore ?? player.health }, canTalk: isFree }, blink);
  if (!isFree) return;
  const hasOpenGoals = goalsView(state).some(({ status }) => status === 'open');
  drawHints(context, clicks, walkHints(isLockedAhead, readingsView(state).length > 0, hasOpenGoals), LEFT, HINT_Y, UI.grey);
}

/** Whether a locked door is right in front of the player. */
export function isFacingLocked({ floorPlan, lockedDoors, stance }: WalkView): boolean {
  const edge = buildingFor(floorPlan).edgeAt(stance, stance.facing);
  return typeof edge === 'object' && lockedDoors.includes(edge);
}

/** Down the left side of the picture, under the strip. */
function drawHarbourLines(context: Context, clicks: Clicks, lines: readonly HarbourLine[], top: number): void {
  lines.forEach(({ text, tone }, i) => {
    const y = top + i * LABEL_HEIGHT;
    context.fillStyle = tone === 'alarm' ? PANEL.alarm : PANEL.label;
    context.fillRect(WINDOW.left, y, textWidth(text) + 8, LABEL_HEIGHT);
    drawHints(context, clicks, text, WINDOW.left + 4, y + 2, UI.white);
  });
}

const labelWidth = ({ text, note }: { text: string; note: string }): number => textWidth(text) + (note ? textWidth(note) + 14 : 8);

function drawLabel(context: Context, { text, note }: { text: string; note: string }, x: number, y: number, back: string, front: string): void {
  context.fillStyle = back;
  context.fillRect(x, y, labelWidth({ text, note }), LABEL_HEIGHT);
  const end = drawText(context, text, x + 4, y + 2, front);
  if (note) drawText(context, note, end + 5, y + 2, UI.amber);
}

/** Paint the walls before they are first looked at. */
export const prepareArt = (view: WalkView): void => void artFor(view.floorPlan, view.look);
