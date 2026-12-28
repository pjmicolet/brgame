import { hunger, isStarving, tiredness, type Contestant, type GameState } from '../sim/index.ts';
import { drawText } from './font.ts';
import { ROW, tableTop, TEXT_PANEL } from './screen.ts';
import { LEFT, LINE, UI } from './style.ts';

type Context = CanvasRenderingContext2D;

export interface Member {
  name: string;
  contestant: Contestant;
  /** What they are holding. In a fight this takes the place of hunger and tiredness. */
  hand?: string;
}

/** The last two columns are hunger and tiredness, or condition and weapon. */
const COLUMNS = { number: LEFT, name: 24, health: 84, third: 142, fourth: 188 } as const;
const BAR_WIDTH = 36;

/** How everyone in the group is doing, one row each. It sits right above the keys, whatever the screen. */
export function drawGroup(context: Context, state: GameState, group: readonly Member[], blink: boolean): void {
  const isArmed = group.some(({ hand }) => hand !== undefined);
  let y = tableTop(group.length);
  drawText(context, '#', COLUMNS.number, y, UI.blue);
  drawText(context, 'Name', COLUMNS.name, y, UI.blue);
  drawText(context, 'Health', COLUMNS.health, y, UI.blue);
  drawText(context, isArmed ? 'Condition' : 'Hunger', COLUMNS.third, y, UI.blue);
  drawText(context, isArmed ? 'In hand' : 'Tired', COLUMNS.fourth, y, UI.blue);
  group.forEach(({ name, contestant, hand }, i) => {
    y += ROW;
    drawText(context, String(i + 1), COLUMNS.number, y, UI.white);
    drawText(context, name, COLUMNS.name, y, UI.white);
    drawHealth(context, contestant, y);
    if (isArmed) {
      const { label, colour } = conditionOf(contestant, state);
      drawText(context, label, COLUMNS.third, y, colour);
      if (hand) drawText(context, hand, COLUMNS.fourth, y, UI.white);
    } else {
      drawNeeds(context, contestant, state, y, blink);
    }
  });
}

function drawHealth(context: Context, { health, maxHealth }: Contestant, y: number): void {
  const share = health / maxHealth;
  const colour = share > 0.5 ? UI.green : share > 0.25 ? UI.amber : UI.red;
  drawBar(context, COLUMNS.health, y, share, colour);
  drawText(context, String(health), COLUMNS.health + BAR_WIDTH + 3, y, share > 0.25 ? UI.white : UI.red);
}

function drawNeeds(context: Context, contestant: Contestant, { time }: GameState, y: number, blink: boolean): void {
  if (isStarving(contestant, time)) {
    drawText(context, 'Starving', COLUMNS.third, y, blink ? UI.white : UI.red);
  } else {
    const emptiness = hunger(contestant, time);
    drawBar(context, COLUMNS.third, y, emptiness, emptiness > 0.75 ? UI.red : UI.amber);
  }
  const tired = tiredness(contestant);
  drawBar(context, COLUMNS.fourth, y, tired, tired < 1 ? UI.blue : UI.red);
}

function drawBar(context: Context, x: number, y: number, share: number, colour: string): void {
  context.fillStyle = UI.white;
  context.fillRect(x, y, BAR_WIDTH, 7);
  context.fillStyle = UI.empty;
  context.fillRect(x + 1, y + 1, BAR_WIDTH - 2, 5);
  context.fillStyle = colour;
  const filled = Math.round((BAR_WIDTH - 2) * share);
  context.fillRect(x + 1, y + 1, share > 0 ? Math.max(1, filled) : 0, 5);
}

/** The most pressing thing about how someone is doing. */
function conditionOf(contestant: Contestant, { time }: GameState): { label: string; colour: string } {
  if (isStarving(contestant, time)) return { label: 'Starving', colour: UI.red };
  if (tiredness(contestant) > 0.7) return { label: 'Exhausted', colour: UI.red };
  if (hunger(contestant, time) > 0.75) return { label: 'Hungry', colour: UI.amber };
  if (tiredness(contestant) > 0) return { label: 'Tired', colour: UI.amber };
  return { label: 'Well', colour: UI.white };
}

/** The top of the first line in the panel under a picture. */
export const TEXT_TOP = TEXT_PANEL.top + 3;

/** What just happened, at the top of the panel under a picture. Up to `TEXT_LINES` if the table is there too. */
export function drawLines(context: Context, lines: readonly (string | { text: string; colour: string })[]): void {
  lines.forEach((line, i) => {
    const { text, colour } = typeof line === 'string' ? { text: line, colour: UI.white } : line;
    drawText(context, text, LEFT, TEXT_TOP + i * LINE, colour);
  });
}
