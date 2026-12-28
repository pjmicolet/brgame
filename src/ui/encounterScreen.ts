import { encounterView, type Contestant, type GameState } from '../sim/index.ts';
import type { Clicks } from './clicks.ts';
import { CHOICES_WIDTH, entriesOf, isDeciding, LOOKS_WIDTH, ROWS, type EncounterMenu, type EncounterPage, type Entry } from './encounterMenu.ts';
import { listLooks, nameInHand, TONE_COLOURS } from './encounterText.ts';
import { drawText } from './font.ts';
import { drawFrame, drawGlass } from './frame.ts';
import { textWidth } from './glyphs.ts';
import { drawGroup, drawLines } from './groupTable.ts';
import { drawClickable, drawHints, WHOLE_SCREEN } from './hints.ts';
import { HINT_Y, TEXT_PANEL, WINDOW } from './screen.ts';
import { drawStrip } from './strip.ts';
import { LEFT, LINE, PANEL, UI } from './style.ts';
import { drawTalk } from './talkScreen.ts';

type Context = CanvasRenderingContext2D;

/** Around and over the people, who are drawn by `drawPeople`. Fights look different, but work the same. */
export function drawEncounter(
  context: Context,
  clicks: Clicks,
  state: GameState,
  player: Contestant,
  menu: EncounterMenu,
  blink: boolean,
): void {
  const page = menu.pages[menu.page] as EncounterPage;
  if (page.screen === 'talk') return drawTalk(context, clicks, state, player, menu);
  const isFight = page.screen === 'fight';
  // A red edge, so that a fight is never taken for anything else.
  drawFrame(context, { picture: WINDOW, panel: TEXT_PANEL, ...(isFight ? { accent: PANEL.alarm } : {}) });
  const alarm = page.isAttack ? { isAlarm: true, end: 'You are under attack!' } : {};
  const top = drawStrip(context, state, player, alarm);
  if (page.view && page.figure !== 'gone') drawLooks(context, page, top);

  const isChoosing = isDeciding(menu, state);
  if (isChoosing) drawChoices(context, clicks, entriesOf(state, menu.isArming), menu, top);
  else clicks.add(WHOLE_SCREEN, { type: 'press', key: 'Enter' });

  // Only a fight has someone's weapon in the state, and only while it lasts.
  const fight = (isChoosing ? encounterView(state) : page.view)?.fight;
  const hand = isFight && fight ? { hand: nameInHand(fight.inHand, fight.shots) } : {};
  const contestant = { ...player, health: isChoosing ? player.health : page.health };
  const lines = page.lines.map(({ text, tone }) => ({ text, colour: TONE_COLOURS[tone] }));
  const hint = !isChoosing
    ? 'Enter: go on   P: flag'
    : menu.isArming
      ? 'Up, down: choose   Enter: do it   Esc: back'
      : 'Up, down: choose   Enter: do it   P: flag';
  drawLines(context, lines);
  drawGroup(context, clicks, state, { contestant, ...hand }, blink);
  drawHints(context, clicks, hint, LEFT, HINT_Y, UI.grey);
}

/** What the player can make out about them. */
function drawLooks(context: Context, { view, screen, figure }: EncounterPage, top: number): void {
  if (!view) return;
  const looks = listLooks(figure === 'body' ? { ...view, stage: 'spoils' } : view);
  const isFighting = screen === 'fight' && figure !== 'body' && view.fight !== null;
  const lines = [...(isFighting ? [{ text: `Round ${view.fight?.round}`, isDim: true }] : []), ...looks];
  drawGlass(context, { left: WINDOW.left, top, width: LOOKS_WIDTH, height: lines.length * LINE + 3 });
  lines.forEach(({ text, isDim }, i) =>
    drawText(context, text, WINDOW.left + 4, top + 2 + i * LINE, isDim ? UI.grey : UI.white),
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
  const isLong = entries.length > ROWS;
  drawGlass(context, { left, top, width: CHOICES_WIDTH, height: (shown.length + (isLong ? 1 : 0)) * LINE + 3 });
  shown.forEach(({ label, cost }, i) => {
    const y = top + 2 + i * LINE;
    const index = first + i;
    const isChosen = index === choice;
    clicks.add({ left, top: y - 2, width: CHOICES_WIDTH, height: LINE }, { type: 'choose', choice: index });
    if (isChosen) drawText(context, '>', left + 3, y, UI.amber);
    drawText(context, label, left + 10, y, isChosen ? UI.white : UI.grey);
    if (cost) drawText(context, cost, right - 3 - textWidth(cost), y, UI.amber);
  });
  if (!isLong) return;
  const count = `${choice + 1}/${entries.length}`;
  const y = top + 2 + ROWS * LINE;
  drawText(context, count, right - 3 - textWidth(count), y, UI.amber);
  drawClickable(context, clicks, 'Tab: more', left + 10, y, UI.grey, { type: 'press', key: 'Tab' });
}
