import { companionsView, encounterChoices, encounterView, type Contestant, type GameState, type ItemType } from '../sim/index.ts';
import type { Clicks } from './clicks.ts';
import { drawCrowd, drawCrowdChoices } from './crowdScreen.ts';
import { CHOICES_WIDTH, entriesOf, isCrowd, isDeciding, isUnanswered, LOOKS_WIDTH, ROWS, unansweredHint, type EncounterMenu, type EncounterPage, type Entry } from './encounterMenu.ts';
import { layoutWays, rowsOf } from './doorLayout.ts';
import { foesIn, nameAll, noteOn } from './fightText.ts';
import { describeLook, listLooks, nameInHand, suspicionOf, TONE_COLOURS, type Look } from './encounterText.ts';
import { drawText } from './font.ts';
import { drawFrame, drawGlass } from './frame.ts';
import { textWidth } from './glyphs.ts';
import { drawGroup, drawLines } from './groupTable.ts';
import { drawClickable, drawHints, WHOLE_SCREEN } from './hints.ts';
import { HINT_Y, TEXT_PANEL, WINDOW } from './screen.ts';
import type { PlacedWay } from './placeMode.ts';
import { drawDoorChoice } from './placeScreen.ts';
import { drawStrip } from './strip.ts';
import { LEFT, LINE, PANEL, TEXT_LINES, textLines, UI } from './style.ts';
import { accentFor, drawTalk } from './talkScreen.ts';

type Context = CanvasRenderingContext2D;

/** Around and over the people, who are drawn by `drawPeople`. Fights look different, but work the same. */
export function drawEncounter(
  context: Context,
  clicks: Clicks,
  state: GameState,
  player: Contestant,
  menu: EncounterMenu,
  blink: boolean,
  ways: readonly PlacedWay[] = [],
): void {
  const page = menu.pages[menu.page] as EncounterPage;
  if (page.screen === 'talk') return drawTalk(context, clicks, state, player, menu, blink);
  const isFight = page.screen === 'fight';
  // A red edge, so that a fight is never taken for anything else.
  drawFrame(context, { picture: WINDOW, panel: TEXT_PANEL, ...(isFight ? { accent: PANEL.alarm } : accentFor(page)) });
  const isGroup = isCrowd(page);
  const alarm = page.isAttack ? { isAlarm: true, end: page.fighters ? 'Your group is under attack!' : 'You are under attack!' } : {};
  const round = isGroup && page.view?.fight && !page.isAttack ? { about: `Round ${page.view.fight.round}` } : {};
  const isChoosing = isDeciding(menu, state);
  const isWaiting = isUnanswered(menu, state);
  const isPicking = isChoosing && menu.isPickingDoor === true;
  const isChase = page.view?.stage === 'chase';
  // Several opponents have it over the head of whoever offers.
  const offer = isWaiting && !isGroup && encounterView(state)?.fight?.offer ? { end: 'Peace is offered' } : {};
  // Their looks would cover the door that they take.
  const looks = isChase && page.figure === 'there' ? { end: describeLook(page.view) } : {};
  const top = isPicking ? 0 : drawStrip(context, state, player, { ...alarm, ...round, ...offer, ...looks });

  if (!isChoosing) clicks.add(WHOLE_SCREEN, { type: 'press', key: 'Enter' });
  if (isPicking) {
    const away = encounterChoices(state).find((one) => (one.type === 'flee' || one.type === 'slip-away') && one.room === (ways[menu.choice ?? 0]?.to));
    if (away) drawDoorChoice(context, clicks, state, player, ways, menu.choice, away);
  } else if (isGroup) {
    drawCrowd(context, clicks, state, menu, isChoosing);
    if (isChoosing) drawCrowdChoices(context, clicks, state, menu);
  } else {
    if (page.view && page.figure !== 'gone' && !isChase) drawLooks(context, state, page, top);
    if (isChoosing) drawChoices(context, clicks, entriesOf(state, menu.isArming, menu.aim), menu, top);
  }

  // Only a fight has someone's weapon in the state, and only while it lasts.
  const fight = (isChoosing ? encounterView(state) : page.view)?.fight;
  const you = page.fighters?.find(({ isYou }) => isYou);
  const hand = isFight && you ? { hand: nameHand(you.weapon, player) } : isFight && fight ? { hand: nameInHand(fight.inHand, fight.shots) } : {};
  const contestant = { ...player, health: isChoosing ? player.health : page.health };
  const lines = page.lines.map(({ text, tone }) => ({ text, colour: TONE_COLOURS[tone] }));
  const hint = !isChoosing
    ? page.fighters && menu.page < menu.pages.length - 1 ? 'Enter: go on   Esc: skip   P: flag' : 'Enter: go on   P: flag'
    : isPicking
      ? isWaiting ? unansweredHint(menu, state) : 'Left, right: which door   Enter: run   Esc: back'
    : isWaiting
      ? unansweredHint(menu, state)
    : isGroup
      ? 'Left, right: whom   Up, down: what   Enter: do it'
    : menu.isArming
      ? 'Up, down: choose   Enter: do it   Esc: back'
      : 'Up, down: choose   Enter: do it   P: flag';
  if (!isPicking) drawLines(context, lines);
  // The table makes way for a long list of doors, as it does for a conversation.
  const rows = isPicking ? rowsOf(layoutWays(ways)) : 0;
  const isCovered = rows > (isFight ? TEXT_LINES : textLines(companionsView(state).length));
  if (!isCovered) drawGroup(context, clicks, state, { contestant, ...hand, fighters: page.fighters }, blink);
  drawHints(context, clicks, hint, LEFT, HINT_Y, isWaiting ? (blink ? UI.white : UI.amber) : UI.grey);
}

const nameHand = (weapon: ItemType | 'none', { items }: Contestant): string =>
  weapon === 'none' ? nameInHand(null, null) : nameInHand(weapon, items.find(({ type }) => type === weapon)?.shots ?? null);

/** What the player can make out about them. */
function drawLooks(context: Context, state: GameState, { view: latest, fighters, screen, figure }: EncounterPage, top: number): void {
  if (!latest) return;
  const [foe] = foesIn(fighters ?? []);
  // How they were by this page, which may be before others struck them.
  const view = foe?.condition ? { ...latest, condition: foe.condition, weapon: foe.weapon } : latest;
  const looks: Look[] = listLooks(figure === 'body' ? { ...view, stage: 'spoils' } : view, suspicionOf(view, state));
  const isFighting = screen === 'fight' && figure !== 'body' && view.fight !== null;
  const note = foe && fighters && isFighting ? noteOn(foe, nameAll(fighters), null) : null;
  const lines: Look[] = [...(isFighting ? [{ text: `Round ${view.fight?.round}`, isDim: true }] : []), ...looks, ...(note ? [{ text: note.text, isDim: false }] : [])];
  drawGlass(context, { left: WINDOW.left, top, width: LOOKS_WIDTH, height: lines.length * LINE + 3 });
  lines.forEach(({ text, isDim, isAlert }, i) =>
    drawText(context, text, WINDOW.left + 4, top + 2 + i * LINE, isAlert ? UI.amber : isDim ? UI.grey : UI.white),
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
    drawText(context, label, left + 10, y, isChosen || choice === null ? UI.white : UI.grey);
    if (cost) drawText(context, cost, right - 3 - textWidth(cost), y, UI.amber);
  });
  if (!isLong) return;
  const count = `${choice === null ? '-' : choice + 1}/${entries.length}`;
  const y = top + 2 + ROWS * LINE;
  drawText(context, count, right - 3 - textWidth(count), y, UI.amber);
  drawClickable(context, clicks, 'Tab: more', left + 10, y, UI.grey, { type: 'press', key: 'Tab' });
}
