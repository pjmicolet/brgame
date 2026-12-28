import { encounterView, type Contestant, type GameState } from '../sim/index.ts';
import { LINE, UI } from './box.ts';
import type { Clicks } from './clicks.ts';
import { CHOICES_WIDTH, entriesOf, isDeciding, LOOKS_WIDTH, ROWS, type EncounterMenu, type EncounterPage, type Entry } from './encounterMenu.ts';
import { listLooks, nameWeapon, type Tone } from './encounterText.ts';
import { drawText } from './font.ts';
import { drawFrame, drawGroup, PANEL } from './frame.ts';
import { textWidth } from './glyphs.ts';
import { drawClickable, WHOLE_SCREEN } from './hints.ts';
import { WINDOW } from './screen.ts';

type Context = CanvasRenderingContext2D;

const TONES: Readonly<Record<Tone, string>> = { plain: UI.white, alert: UI.amber, hurt: UI.red };
const BANNER_HEIGHT = 15;

/** Around and over the people, who are drawn by `drawPeople`. Fights look different, but work the same. */
export function drawEncounter(
  context: Context,
  clicks: Clicks,
  state: GameState,
  player: Contestant,
  menu: EncounterMenu,
): void {
  const page = menu.pages[menu.page] as EncounterPage;
  drawFrame(context);
  const isFight = page.screen === 'fight';
  if (isFight) drawFightFrame(context);
  const top = WINDOW.top + (page.isAttack ? BANNER_HEIGHT : 0);
  if (page.isAttack) drawBanner(context, 'You are under attack!');
  if (page.view && page.figure !== 'gone') drawLooks(context, page, top);

  const isChoosing = isDeciding(menu, state);
  if (isChoosing) drawChoices(context, clicks, entriesOf(state, menu.isArming), menu, top);
  else clicks.add(WHOLE_SCREEN, { type: 'press', key: 'Enter' });

  // Only a fight has someone's weapon in the state, and only while it lasts.
  const fight = (isChoosing ? encounterView(state) : page.view)?.fight;
  const hand = isFight && fight ? { hand: nameWeapon(fight.inHand, fight.shots) } : {};
  const contestant = { ...player, health: isChoosing ? player.health : page.health };
  const lines = page.lines.map(({ text, tone }) => ({ text, colour: TONES[tone] }));
  const hint = !isChoosing
    ? 'Enter: go on   P: flag'
    : menu.isArming
      ? 'Up, down: choose   Enter: do it   Esc: back'
      : 'Up, down: choose   Enter: do it   P: flag';
  drawGroup(context, clicks, state, [{ name: 'You', contestant, ...hand }], lines, hint);
}

/** A red edge around the window, so that a fight is never taken for anything else. */
function drawFightFrame(context: Context): void {
  const { left, top, width, height } = WINDOW;
  context.fillStyle = UI.red;
  context.fillRect(left - 3, top - 3, width + 6, height + 6);
  context.fillStyle = UI.black;
  context.fillRect(left - 1, top - 1, width + 2, height + 2);
  context.clearRect(left, top, width, height);
}

function drawBanner(context: Context, text: string): void {
  const { left, top, width } = WINDOW;
  context.fillStyle = UI.red;
  context.fillRect(left, top, width, BANNER_HEIGHT);
  drawText(context, text, left + Math.round((width - textWidth(text)) / 2), top + 4, UI.white);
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
