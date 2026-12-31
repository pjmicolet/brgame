import type { GameState } from '../sim/index.ts';
import type { Clicks } from './clicks.ts';
import {
  ARROW,
  CELL,
  collarChoices,
  digitAreas,
  KEYPAD_HINTS,
  keypadWords,
  WHOSE_HINTS,
  type CollarMenu,
  type Keypad,
} from './collar.ts';
import { drawDialog, type DialogLine } from './dialog.ts';
import { drawText } from './font.ts';
import { drawBox } from './frame.ts';
import { textWidth } from './glyphs.ts';
import { drawHints } from './hints.ts';
import { SCREEN } from './screen.ts';
import { LINE, PANEL, UI } from './style.ts';

/** The screens of `collar.ts`: the list of whose collar, and the keypad. */

export function drawCollar(context: CanvasRenderingContext2D, clicks: Clicks, state: GameState, menu: CollarMenu): void {
  if (menu.stage === 'whose') {
    const lines: DialogLine[] = [
      { text: 'Whose collar?', colour: UI.amber },
      ...collarChoices(state).map(({ label, canTry }, index) => ({
        text: label,
        colour: canTry && index === menu.choice ? UI.white : UI.grey,
        option: { index, isChosen: index === menu.choice },
      })),
      { text: WHOSE_HINTS, colour: UI.grey },
    ];
    drawDialog(context, clicks, lines);
    return;
  }
  drawKeypad(context, clicks, state, menu);
}

function drawKeypad(context: CanvasRenderingContext2D, clicks: Clicks, state: GameState, menu: Keypad): void {
  const { title, warning, cost, lastTry } = keypadWords(state, menu);
  clicks.clear();
  const texts = [title, warning ?? '', cost, ...lastTry, ...KEYPAD_HINTS];
  const width = Math.max(...texts.map(textWidth)) + 24;
  const cells = CELL.height + 2 * (ARROW + 4);
  const height = (texts.length - (warning ? 0 : 1)) * LINE + cells + 20;
  const left = Math.round((SCREEN.width - width) / 2);
  const top = Math.round((SCREEN.height - height) / 2) - 12;
  drawBox(context, { left, top, width, height });
  let y = top + 10;
  const middle = (text: string) => Math.round((SCREEN.width - textWidth(text)) / 2);
  const line = (text: string, colour: string) => {
    drawHints(context, clicks, text, middle(text), y, colour);
    y += LINE;
  };
  line(title, UI.amber);
  if (warning) line(warning, UI.red);
  drawDigits(context, clicks, menu, y + 1);
  y += cells + 3;
  line(cost, UI.white);
  if (lastTry.length > 0) {
    context.fillStyle = PANEL.alarm;
    context.fillRect(left + 6, y - 2, width - 12, lastTry.length * LINE);
    for (const text of lastTry) line(text, UI.white);
  }
  for (const text of KEYPAD_HINTS) line(text, UI.grey);
}

/** Four cells, with an arrow above and below each to turn its digit. */
function drawDigits(context: CanvasRenderingContext2D, clicks: Clicks, { digits, cursor }: Keypad, top: number): void {
  for (const { box, click } of digitAreas(top)) {
    clicks.add(box, click);
    if (click.type !== 'choose') continue;
    const { left, top: cellTop, width, height } = box;
    const colour = click.choice === cursor ? UI.amber : UI.grey;
    context.fillStyle = colour;
    context.fillRect(left, cellTop, width, height);
    context.fillStyle = PANEL.label;
    context.fillRect(left + 1, cellTop + 1, width - 2, height - 2);
    const digit = digits[click.choice] ?? null;
    const text = digit === null ? '_' : String(digit);
    drawText(context, text, left + Math.ceil((width - textWidth(text)) / 2), cellTop + 4, UI.white);
    context.fillStyle = colour;
    // Rows of a triangle, narrow at its point.
    for (let row = 0; row < ARROW; row++) {
      const half = row + 1;
      context.fillRect(left + width / 2 - half, top + row, 2 * half, 1);
      context.fillRect(left + width / 2 - half, cellTop + height + 3 + ARROW - 1 - row, 2 * half, 1);
    }
  }
}
