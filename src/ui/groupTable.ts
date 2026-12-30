import {
  companionsView,
  hunger,
  isStarving,
  tiredness,
  type CompanionView,
  type Contestant,
  type GameState,
} from '../sim/index.ts';
import type { Clicks } from './clicks.ts';
import { describeCompanion, shortNameOf } from './companionText.ts';
import { stateOf, type Fighters } from './fightText.ts';
import { SHORT_CONDITIONS } from './encounterText.ts';
import { drawText } from './font.ts';
import { itemLabel } from './text.ts';
import { drawClickable } from './hints.ts';
import { ROW, tableRows, tableTop, TEXT_PANEL, WINDOW } from './screen.ts';
import { LEFT, LINE, UI } from './style.ts';

type Context = CanvasRenderingContext2D;

export interface You {
  contestant: Contestant;
  /** What they are holding. In a fight this takes the place of hunger and tiredness. */
  hand?: string;
  /** Everyone in a fight of several people. Those on the player's side stay in the table to its end. */
  fighters?: Fighters | null;
  /** Whether the player is free to turn to a companion. */
  canTalk?: boolean;
}

/** The last two columns are hunger and tiredness, or condition and weapon. */
const COLUMNS = { number: LEFT, name: 24, health: 84, third: 142, fourth: 191, key: 218 } as const;
const BAR_WIDTH = 36;

/** How everyone in the group is doing, one row each. It sits right above the keys, whatever the screen. */
export function drawGroup(
  context: Context,
  clicks: Clicks,
  state: GameState,
  { contestant, hand, fighters = null, canTalk = false }: You,
  blink: boolean,
): void {
  const mates = (fighters ?? []).filter(({ side, isYou }) => side === 'yours' && !isYou);
  // Anyone who was too far away to take part is told of as usual.
  const companions = companionsView(state).filter(({ id }) => !mates.some((mate) => mate.id === id));
  const isArmed = hand !== undefined;
  const rows = isArmed ? 1 + mates.length + companions.length : tableRows(companions.length);
  let y = tableTop(rows);
  const drawHeadings = (third: string, fourth: string) => {
    drawText(context, third, COLUMNS.third, y, UI.blue);
    drawText(context, fourth, COLUMNS.fourth, y, UI.blue);
  };
  drawText(context, '#', COLUMNS.number, y, UI.blue);
  drawText(context, 'Name', COLUMNS.name, y, UI.blue);
  drawText(context, 'Health', COLUMNS.health, y, UI.blue);
  if (!isArmed) drawHeadings('Hunger', 'Tired');
  // With others in it, the column has what they are doing as well.
  else drawHeadings(rows > 1 ? 'State' : 'Condition', 'In hand');
  y += ROW;
  drawText(context, '1', COLUMNS.number, y, UI.white);
  drawText(context, 'You', COLUMNS.name, y, UI.white);
  drawHealth(context, contestant, y);
  if (isArmed) {
    const { label, colour } = conditionOf(contestant, state);
    drawText(context, label, COLUMNS.third, y, colour);
    drawText(context, hand, COLUMNS.fourth, y, UI.white);
  } else {
    drawNeeds(context, contestant, state, y, blink);
  }
  mates.forEach((mate, i) => {
    y += ROW;
    drawText(context, String(i + 2), COLUMNS.number, y, UI.white);
    drawMate(context, mate, state.playerId, y);
  });
  if (!isArmed && companions.length > 0) {
    y += ROW;
    drawHeadings('Doing', 'Where');
    if (canTalk && companions.some((one) => one.canTalk || one.canAttack)) {
      const label = companions.some((one) => one.canTalk) ? 'G: talk' : 'G: act';
      drawClickable(context, clicks, label, COLUMNS.key, y, UI.grey, { type: 'press', key: 'G' });
    }
  }
  companions.forEach((companion, i) => {
    y += ROW;
    drawText(context, String(mates.length + i + 2), COLUMNS.number, y, UI.white);
    drawCompanion(context, companion, isArmed, y);
    if (!canTalk || !companion.canTalk) return;
    clicks.add({ left: WINDOW.left, top: y - 2, width: WINDOW.width, height: ROW }, { type: 'talk-to', companion: companion.id });
  });
}

/** Someone who fights on the player's side, or did. */
function drawMate(context: Context, mate: Fighters[number], playerId: number, y: number): void {
  const { condition, doing, weapon } = mate;
  const isGone = doing === 'dead' || doing === 'fled';
  drawText(context, shortNameOf(mate), COLUMNS.name, y, isGone ? UI.grey : UI.white);
  const state = stateOf(mate, playerId);
  if (isGone) {
    drawText(context, state, COLUMNS.health, y, doing === 'dead' ? UI.red : UI.grey);
    return;
  }
  if (condition) drawText(context, SHORT_CONDITIONS[condition], COLUMNS.health, y, CONDITION_COLOURS[condition]);
  const isFighting = doing === 'ready' || doing === 'striking' || doing === 'protecting';
  drawText(context, state, COLUMNS.third, y, isFighting ? UI.white : UI.amber);
  drawText(context, weapon === 'none' ? 'Bare hands' : itemLabel(weapon), COLUMNS.fourth, y, UI.white);
}

export const CONDITION_COLOURS: Readonly<Record<NonNullable<CompanionView['condition']>, string>> = {
  unhurt: UI.green,
  hurt: UI.amber,
  'badly-hurt': UI.red,
  'barely-standing': UI.red,
};

function drawCompanion(context: Context, companion: CompanionView, isArmed: boolean, y: number): void {
  const { condition } = companion;
  const { health, third, fourth } = describeCompanion(companion, isArmed);
  drawText(context, shortNameOf(companion), COLUMNS.name, y, condition ? UI.white : UI.grey);
  drawText(context, health, COLUMNS.health, y, condition ? CONDITION_COLOURS[condition] : UI.grey);
  drawText(context, third, COLUMNS.third, y, UI.grey);
  drawText(context, fourth, COLUMNS.fourth, y, isArmed ? UI.white : UI.grey);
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
  if (contestant.health === 0) return { label: 'Dead', colour: UI.red };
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
