import { encounterView, type Action, type Contestant, type GameState, type ItemType } from '../sim/index.ts';
import type { Clicks } from './clicks.ts';
import { drawCrowd, drawCrowdChoices } from './crowdScreen.ts';
import { CHOICES_WIDTH, entriesOf, isCrowd, isDeciding, isUnanswered, LOOKS_WIDTH, ROWS, unansweredHint, type EncounterMenu, type EncounterPage, type Entry } from './encounterMenu.ts';
import { foesIn, nameAll, noteOn } from './fightText.ts';
import { describeLook, listLooks, nameInHand, suspicionOf, TONE_COLOURS, type Look } from './encounterText.ts';
import { drawText } from './font.ts';
import { drawFrame, drawGlass } from './frame.ts';
import { textWidth } from './glyphs.ts';
import { drawGroup, drawLines } from './groupTable.ts';
import { drawClickable, drawHints, WHOLE_SCREEN } from './hints.ts';
import { HINT_Y, TEXT_PANEL, WINDOW } from './screen.ts';
import { analyseMeaning, DEMANDS, threatOn } from './threatText.ts';
import { drawStrip } from './strip.ts';
import { LEFT, LINE, PANEL, UI } from './style.ts';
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
): void {
  const page = menu.pages[menu.page] as EncounterPage;
  if (page.screen === 'talk') return drawTalk(context, clicks, state, player, menu, blink);
  const isFight = page.screen === 'fight';
  // A red edge, so that a fight is never taken for anything else.
  drawFrame(context, { picture: WINDOW, panel: TEXT_PANEL, ...(isFight ? { accent: PANEL.alarm } : accentFor(page)) });
  const isGroup = isCrowd(page);
  const alarm = page.isAttack
    ? { isAlarm: true, end: page.fighters ? 'Your group is under attack!' : 'You are under attack!' }
    : page.headline
      ? { isAlarm: true, end: page.headline }
      : page.isCritical
      ? { isAlarm: true, end: 'Critical blow!' }
      : {};
  const round = isGroup && page.view?.fight && !page.isAttack ? { about: `Round ${page.view.fight.round}` } : {};
  const isChoosing = isDeciding(menu, state);
  const isWaiting = isUnanswered(menu, state);
  const isChase = page.view?.stage === 'chase';
  // Several opponents have it over the head of whoever offers.
  const offer = isWaiting && !isGroup && encounterView(state)?.fight?.offer ? { end: 'Peace is offered' } : {};
  // Their looks would cover them as they go.
  const looks = isChase && page.figure === 'there' ? { end: describeLook(page.view) } : {};
  const threat = page.figure === 'there' ? threatOn(page.view) : null;
  const demand = threat ? { end: DEMANDS[threat.demand] } : {};
  const top = drawStrip(context, state, player, { ...demand, ...alarm, ...round, ...offer, ...looks });

  if (!isChoosing) clicks.add(WHOLE_SCREEN, { type: 'press', key: 'Enter' });
  if (isGroup) {
    drawCrowd(context, clicks, state, menu, isChoosing);
    if (isChoosing) drawCrowdChoices(context, clicks, state, menu);
  } else {
    if (page.view && page.figure !== 'gone' && !isChase) drawLooks(context, state, page, top);
    if (isChoosing) drawChoices(context, clicks, entriesOf(state, menu.isArming, menu.aim), menu, top);
    const meanings = page.view?.stage === 'spotted' ? MEANINGS : encounterView(state)?.stage === 'bluff' ? BLUFF_MEANINGS : null;
    const analysing = analyseMeaning(state, encounterView(state));
    if (isChoosing) drawMeaning(context, analysing ? { analyse: analysing } : meanings, entriesOf(state, menu.isArming, menu.aim)[menu.choice ?? -1]);
  }

  // Only a fight has someone's weapon in the state, and only while it lasts.
  const fight = (isChoosing ? encounterView(state) : page.view)?.fight;
  const you = page.fighters?.find(({ isYou }) => isYou);
  const hand = isFight && you ? { hand: nameHand(you.weapon, player) } : isFight && fight ? { hand: nameInHand(fight.inHand, fight.shots) } : {};
  const contestant = { ...player, health: isChoosing ? player.health : page.health };
  const lines = page.lines.map(({ text, tone }) => ({ text, colour: TONE_COLOURS[tone] }));
  const hint = !isChoosing
    ? page.fighters && menu.page < menu.pages.length - 1 ? 'Enter: go on   Esc: skip   P: flag' : 'Enter: go on   P: flag'
    : isWaiting
      ? unansweredHint(menu, state)
    : isGroup
      ? 'Left, right: whom   Up, down: what   Enter: do it'
    : menu.isArming
      ? 'Up, down: choose   Enter: do it   Esc: back'
      : 'Up, down: choose   Enter: do it   P: flag';
  drawLines(context, lines);
  drawGroup(context, clicks, state, { contestant, ...hand, fighters: page.fighters }, blink);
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

/** What the choices mean for someone who has not noticed the player, who has to know before choosing. */
const MEANINGS: Readonly<Partial<Record<Action['type'], string>>> = {
  watch: 'Learn more about them, without being seen.',
  hide: 'Stay put, out of sight, until they are gone.',
  'slip-away': 'Back the way you came. The safest way out.',
  'sneak-past': 'Go on past them. Riskier than slipping away.',
  approach: 'Walk up to them. Up close, they startle more.',
  talk: 'Speak from here. They may be startled.',
  attack: 'Strike before they know: a far heavier blow.',
};

/** The same when someone says that the gun is empty. */
export const BLUFF_MEANINGS: typeof MEANINGS = {
  'fire-round': 'Prove it. The shot is heard far off.',
  'back-down': 'They will know you would not.',
  attack: 'Go for them.',
};

/** Along the bottom of the picture, under the choice that is selected. */
function drawMeaning(context: Context, meanings: typeof MEANINGS | null, entry: Entry | undefined): void {
  const text = typeof entry?.use === 'object' ? meanings?.[entry.use.type] : undefined;
  if (!text) return;
  const top = WINDOW.top + WINDOW.height - LINE - 3;
  drawGlass(context, { left: WINDOW.left, top, width: WINDOW.width, height: LINE + 3 });
  drawText(context, text, WINDOW.left + Math.round((WINDOW.width - textWidth(text)) / 2), top + 3, UI.white);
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
