import type { GameState } from '../sim/index.ts';
import type { Clicks } from './clicks.ts';
import { drawDialog } from './dialog.ts';
import { drawText } from './font.ts';
import { drawFrame } from './frame.ts';
import { textWidth } from './glyphs.ts';
import { describeEntry, GOAL_ROWS, listEntries, pagesOf, rowsInView, type GoalMenu } from './goalMenu.ts';
import { drawHints } from './hints.ts';
import { HINT_Y, PAGE, STRIP_HEIGHT } from './screen.ts';
import { drawTime } from './strip.ts';
import { LEFT, LINE, RIGHT, TEXT_WIDTH, UI } from './style.ts';

const RULE_Y = PAGE.top + STRIP_HEIGHT;
const LIST_Y = RULE_Y + 5;
const DETAILS_Y = LIST_Y + GOAL_ROWS * LINE + 7;

export function goalHints(isOpen: boolean, pages: number): string {
  return ['Up, down: choose', ...(pages > 1 ? ['Left, right: more'] : []), ...(isOpen ? ['X: give up'] : []), 'J: close'].join('   ');
}

/** What the player has taken on for others, who was asking about them, and what they have read. */
export function drawGoals(context: CanvasRenderingContext2D, clicks: Clicks, state: GameState, menu: GoalMenu): void {
  const { choice, page, isDropping } = menu;
  const entries = listEntries(state);
  const entry = entries[choice];
  if (!entry) return;
  const goal = entry.type === 'goal' ? entry.goal : null;
  const right = (text: string, y: number, colour: string) => drawText(context, text, RIGHT - textWidth(text), y, colour);
  drawFrame(context, { panel: PAGE });
  drawTime(context, state.time);
  const name = entry.type === 'reading' || entry.type === 'trail' ? 'Read' : 'Goals';
  right(entries.length >= GOAL_ROWS ? `${name} ${choice + 1}/${entries.length}` : name, PAGE.top + 3, UI.amber);
  context.fillStyle = UI.amber;
  context.fillRect(LEFT, RULE_Y, TEXT_WIDTH, 1);

  rowsInView(entries, choice).forEach(({ entry: one, index, heading = '' }, i) => {
    const y = LIST_Y + i * LINE;
    if (!one || index === null) return void drawText(context, heading, LEFT, y, UI.blue);
    const isChosen = index === choice;
    const { title, status, colour } = describeEntry(one);
    clicks.add({ left: LEFT, top: y - 2, width: TEXT_WIDTH, height: LINE }, { type: 'choose', choice: index });
    if (isChosen) drawText(context, '>', LEFT, y, UI.amber);
    drawText(context, title, LEFT + 10, y, isChosen ? UI.white : UI.grey);
    right(status, y, colour);
  });
  context.fillStyle = UI.grey;
  context.fillRect(LEFT, DETAILS_Y - 5, TEXT_WIDTH, 1);

  const pages = pagesOf(entry, state);
  (pages[page] ?? []).forEach(({ text, colour }, i) => drawText(context, text, LEFT, DETAILS_Y + i * LINE, colour));
  drawHints(context, clicks, goalHints(goal?.status === 'open', pages.length), LEFT, HINT_Y, UI.grey);
  if (!isDropping || !goal) return;
  drawDialog(context, clicks, [
    { text: goal.title, colour: UI.white },
    { text: `You gave ${goal.asker.name} your word. Give up?`, colour: UI.white },
    { text: 'Esc to think again', colour: UI.white },
    { text: 'Enter to give up', colour: UI.grey },
  ]);
}
