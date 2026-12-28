import type { Contestant, GameState } from '../sim/index.ts';
import { LINE, UI } from './box.ts';
import type { Clicks } from './clicks.ts';
import { CHOICES_WIDTH, entriesOf, isDeciding, LOOKS_WIDTH, ROWS, type EncounterMenu, type EncounterPage, type Entry } from './encounterMenu.ts';
import { listLooks, type Tone } from './encounterText.ts';
import { drawText } from './font.ts';
import { drawFrame, drawGroup, PANEL } from './frame.ts';
import { textWidth } from './glyphs.ts';
import { drawClickable, WHOLE_SCREEN } from './hints.ts';
import { WINDOW } from './screen.ts';

type Context = CanvasRenderingContext2D;

const TONES: Readonly<Record<Tone, string>> = { plain: UI.white, alert: UI.amber, hurt: UI.red };

/** Around and over the people, who are drawn by `drawPeople`. */
export function drawEncounter(
  context: Context,
  clicks: Clicks,
  state: GameState,
  player: Contestant,
  menu: EncounterMenu,
): void {
  const page = menu.pages[menu.page] as EncounterPage;
  drawFrame(context);
  const { top } = WINDOW;
  if (page.view && page.figure !== 'gone') drawLooks(context, page, top);

  const isChoosing = isDeciding(menu, state);
  if (isChoosing) drawChoices(context, clicks, entriesOf(state, menu.isArming), menu, top);
  else clicks.add(WHOLE_SCREEN, { type: 'press', key: 'Enter' });

  const contestant = { ...player, health: isChoosing ? player.health : page.health };
  const lines = page.lines.map(({ text, tone }) => ({ text, colour: TONES[tone] }));
  const hint = !isChoosing
    ? 'Enter: go on   P: flag'
    : menu.isArming
      ? 'Up, down: choose   Enter: do it   Esc: back'
      : 'Up, down: choose   Enter: do it   P: flag';
  drawGroup(context, clicks, state, [{ name: 'You', contestant }], lines, hint);
}

/** What the player can make out about them. */
function drawLooks(context: Context, { view, screen, figure }: EncounterPage, top: number): void {
  if (!view) return;
  const looks = listLooks(figure === 'body' ? { ...view, stage: 'spoils' } : view);
  const isFighting = screen === 'fight' && figure !== 'body' && view.fight !== null;
  const lines = [...(isFighting ? [{ text: `Round ${view.fight?.round}`, isDim: true }] : []), ...looks];
  context.fillStyle = PANEL;
  context.fillRect(WINDOW.left, top, LOOKS_WIDTH, lines.length * LINE + 5);
  lines.forEach(({ text, isDim }, i) =>
    drawText(context, text, WINDOW.left + 4, top + 4 + i * LINE, isDim ? UI.grey : UI.white),
  );
}

function drawChoices(
  context: Context,
  clicks: Clicks,
  entries: readonly Entry[],
  { choice, first }: EncounterMenu,
  top: number,
): void {
  const left = WINDOW.left + WINDOW.width - CHOICES_WIDTH;
  const right = left + CHOICES_WIDTH;
  const shown = entries.slice(first, first + ROWS);
  context.fillStyle = PANEL;
  context.fillRect(left, top, CHOICES_WIDTH, shown.length * LINE + 5);
  shown.forEach(({ label, cost }, i) => {
    const y = top + 4 + i * LINE;
    const index = first + i;
    const isChosen = index === choice;
    clicks.add({ left, top: y - 2, width: CHOICES_WIDTH, height: LINE }, { type: 'choose', choice: index });
    if (isChosen) drawText(context, '>', left + 3, y, UI.amber);
    drawText(context, label, left + 10, y, isChosen ? UI.white : UI.grey);
    if (cost) drawText(context, cost, right - 3 - textWidth(cost), y, UI.amber);
  });
  if (entries.length <= ROWS) return;
  const count = `${choice + 1}/${entries.length}`;
  const y = top + ROWS * LINE + 5;
  context.fillStyle = PANEL;
  context.fillRect(left, y, CHOICES_WIDTH, LINE);
  drawText(context, count, right - 3 - textWidth(count), y + 1, UI.amber);
  drawClickable(context, clicks, 'Tab: more', left + 10, y + 1, UI.grey, { type: 'press', key: 'Tab' });
}
