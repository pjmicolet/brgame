import type { Contestant, GameState } from '../sim/index.ts';
import { clockAt, hunger, isStarving, tiredness } from '../sim/index.ts';
import { drawBox, LEFT, LINE, UI } from './box.ts';
import type { Clicks } from './clicks.ts';
import { drawText } from './font.ts';
import { textWidth } from './glyphs.ts';
import { drawHints } from './hints.ts';
import { SCREEN, WINDOW, type Box } from './screen.ts';
import { formatTime, quadrantName } from './text.ts';

/**
 * The cold frame around anything seen through the player's own eyes, with a table of the group
 * underneath. It knows nothing about what is inside the window, or of other screens.
 */

type Context = CanvasRenderingContext2D;

const COLD = { face: '#384850', light: '#607880', shade: '#182428' } as const;
export const PANEL = 'rgba(16, 40, 104, 0.72)';
export const TABLE_TOP = 136;

/** Fills the screen, apart from the window, which is left clear for the picture under it. */
export function drawFrame(context: Context): void {
  drawBevel(context, WINDOW.height);
  context.clearRect(WINDOW.left, WINDOW.top, WINDOW.width, WINDOW.height);
}

/** The same frame around one black plate as big as the screen, for reading. */
export function drawPlate(context: Context): void {
  drawBevel(context, SCREEN.height - WINDOW.top * 2);
}

function drawBevel(context: Context, height: number): void {
  const { left, top, width } = WINDOW;
  context.fillStyle = COLD.face;
  context.fillRect(0, 0, SCREEN.width, SCREEN.height);
  context.fillStyle = COLD.light;
  context.fillRect(left - 4, top - 4, width + 8, height + 8);
  context.fillStyle = COLD.shade;
  context.fillRect(left - 4, top - 4, width + 7, height + 7);
  context.fillStyle = UI.black;
  context.fillRect(left - 2, top - 2, width + 4, height + 4);
}

/** Time and place, in the corner of the window. Returns the part of the screen it covers. */
export function drawCorner(context: Context, state: GameState, player: Contestant, lines: readonly string[]): Box {
  const { day } = clockAt(state.time);
  const all = [`Day ${day}  ${formatTime(state.time)}`, `Area ${quadrantName(player.position)}`, ...lines];
  const width = Math.max(...all.map(textWidth)) + 12;
  context.fillStyle = PANEL;
  const height = all.length * LINE + 5;
  context.fillRect(WINDOW.left, WINDOW.top, width, height);
  all.forEach((line, i) => drawText(context, line, WINDOW.left + 6, WINDOW.top + 5 + i * LINE, UI.white));
  return { left: WINDOW.left, top: WINDOW.top, width, height };
}

const COLUMNS = { number: LEFT, name: 24, health: 112, status: 168 } as const;

/** One row for each member of the group, with room underneath for `text`. */
export function drawGroup(
  context: Context,
  clicks: Clicks,
  state: GameState,
  group: readonly { name: string; contestant: Contestant }[],
  text: readonly (string | { text: string; colour: string })[],
  hint: string,
): void {
  drawBox(context, 0, TABLE_TOP, SCREEN.width, SCREEN.height - TABLE_TOP);
  let y = TABLE_TOP + 8;
  drawText(context, '#', COLUMNS.number, y, UI.blue);
  drawText(context, 'Name', COLUMNS.name, y, UI.blue);
  drawText(context, 'Health', COLUMNS.health, y, UI.blue);
  drawText(context, 'Condition', COLUMNS.status, y, UI.blue);
  group.forEach(({ name, contestant }, i) => {
    y += LINE;
    const { health, maxHealth } = contestant;
    drawText(context, String(i + 1), COLUMNS.number, y, UI.white);
    drawText(context, name, COLUMNS.name, y, UI.white);
    drawText(context, `${health}/${maxHealth}`, COLUMNS.health, y, health > maxHealth / 4 ? UI.white : UI.red);
    const { label, colour } = conditionOf(contestant, state);
    drawText(context, label, COLUMNS.status, y, colour);
  });
  y += LINE + 4;
  for (const line of text) {
    const { text: words, colour } = typeof line === 'string' ? { text: line, colour: UI.white } : line;
    drawText(context, words, LEFT, y, colour);
    y += LINE;
  }
  drawHints(context, clicks, hint, LEFT, SCREEN.height - 15, UI.grey);
}

/** The most pressing thing about how someone is doing. */
function conditionOf(contestant: Contestant, { time }: GameState): { label: string; colour: string } {
  if (isStarving(contestant, time)) return { label: 'Starving', colour: UI.red };
  if (tiredness(contestant) > 0.7) return { label: 'Exhausted', colour: UI.red };
  if (hunger(contestant, time) > 0.75) return { label: 'Hungry', colour: UI.amber };
  if (tiredness(contestant) > 0) return { label: 'Tired', colour: UI.amber };
  return { label: 'Well', colour: UI.white };
}
