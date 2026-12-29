import type { EncounterView, FighterView, GameState } from '../sim/index.ts';
import type { Clicks } from './clicks.ts';
import { layoutCrowd, plateLine, standsFor, type Stand } from './crowdLayout.ts';
import { aimOf, entriesOf, type EncounterMenu, type EncounterPage } from './encounterMenu.ts';
import { SHORT_CONDITIONS } from './encounterText.ts';
import { foesIn, nameAll, noteOn, type Fighters, type Named } from './fightText.ts';
import { drawText } from './font.ts';
import { drawGlass } from './frame.ts';
import { textWidth } from './glyphs.ts';
import { CONDITION_COLOURS, TEXT_TOP } from './groupTable.ts';
import { LINE, UI } from './style.ts';
import { itemLabel } from './text.ts';

type Context = CanvasRenderingContext2D;

/** Two or three opponents side by side. They are drawn by `drawPeople`, and this is what is known about them. */
export function drawCrowd(context: Context, clicks: Clicks, state: GameState, menu: EncounterMenu, isChoosing: boolean): void {
  const { fighters, view } = menu.pages[menu.page] as EncounterPage & { fighters: Fighters };
  const foes = foesIn(fighters);
  const nameOf = nameAll(fighters);
  const aim = isChoosing ? aimOf(menu, state) : null;
  standsFor(foes.length).forEach((stand, i) => {
    const foe = foes[i] as FighterView;
    if (foe.doing === 'fled') return;
    const isAimedAt = foe.id === aim;
    drawPlate(context, foe, nameOf(foe.id), stand, isAimedAt);
    // What was offered is only sure once the round is over.
    drawNote(context, foe, nameOf, isChoosing ? view : null, stand);
    if (isAimedAt) drawAim(context, stand);
    if (isChoosing && foe.doing !== 'dead') clicks.add(stand.column, { type: 'aim', target: foe.id });
  });
}

/** Such as "Man A, 30", as the same letter is used in what is told. */
const plateHeading = ({ name, apparentAge }: FighterView, { tag }: Named): string => (name ? tag : `${tag}, ${apparentAge}`);

function drawPlate(context: Context, foe: FighterView, named: Named, { plate }: Stand, isAimedAt: boolean): void {
  drawGlass(context, plate);
  const { condition, weapon } = foe;
  const centred = (text: string, line: number, colour: string) =>
    drawText(context, text, plate.left + Math.round((plate.width - textWidth(text)) / 2), plateLine(plate, line), colour);
  if (isAimedAt) {
    context.fillStyle = UI.amber;
    context.fillRect(plate.left, plate.top, plate.width, LINE);
  }
  centred(plateHeading(foe, named), 0, isAimedAt ? UI.black : UI.white);
  if (!condition) return void centred('Dead', 1, UI.grey);
  centred(SHORT_CONDITIONS[condition], 1, CONDITION_COLOURS[condition]);
  centred(weapon === 'none' ? 'Bare hands' : itemLabel(weapon), 2, UI.white);
}

function drawNote(context: Context, foe: FighterView, nameOf: (id: number) => Named, view: EncounterView | null, { column }: Stand): void {
  const note = foe.doing === 'dead' ? null : noteOn(foe, nameOf, view);
  if (!note) return;
  const width = textWidth(note.text) + 6;
  const left = column.left + Math.round((column.width - width) / 2);
  const box = { left, top: column.top, width, height: LINE };
  if (note.isOffer) {
    context.fillStyle = UI.amber;
    context.fillRect(box.left, box.top, box.width, box.height);
  } else {
    drawGlass(context, box);
  }
  drawText(context, note.text, left + 3, box.top + 2, note.isOffer ? UI.black : UI.white);
}

/** Corners around the one the player is aiming at. */
function drawAim(context: Context, { column, plate }: Stand): void {
  const [left, top, right, bottom] = [column.left, column.top + LINE + 1, column.left + column.width, plate.top + plate.height];
  context.fillStyle = UI.amber;
  const long = 9;
  for (const x of [left, right - 2]) {
    context.fillRect(x, top, 2, long);
    context.fillRect(x, plate.top - 1, 2, bottom - plate.top + 1);
  }
  for (const x of [left, right - long]) context.fillRect(x, top, long, 2);
  context.fillRect(left, bottom - 1, column.width, 1);
}

/** What to do, under the opponents, where the news was. */
export function drawCrowdChoices(context: Context, clicks: Clicks, state: GameState, menu: EncounterMenu): void {
  const entries = entriesOf(state, menu.isArming, menu.aim);
  for (const { index, x, y: down, width } of layoutCrowd(entries, menu.isArming, menu.choice)) {
    const y = TEXT_TOP + down;
    const isChosen = index === menu.choice;
    const { label = '', cost = '', use = 'back' } = entries[index] ?? {};
    const isOffer = typeof use === 'object' && use.type === 'accept-truce';
    clicks.add({ left: x, top: y - 2, width, height: LINE }, { type: 'choose', choice: index });
    if (isChosen) drawText(context, '>', x, y, UI.amber);
    const end = drawText(context, `${label} `, x + 10, y, isOffer ? UI.amber : isChosen || menu.choice === null ? UI.white : UI.grey);
    drawText(context, cost, end, y, UI.amber);
  }
}
