import type { GameState } from '../sim/index.ts';
import type { Clicks } from './clicks.ts';
import { drawDialog } from './dialog.ts';
import { drawText } from './font.ts';
import { drawFrame } from './frame.ts';
import { textWidth } from './glyphs.ts';
import { describeGoal, GOAL_ROWS, listGoals, STATUS, type GoalMenu } from './goalMenu.ts';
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

/** What the player has taken on for others. */
export function drawGoals(context: CanvasRenderingContext2D, clicks: Clicks, state: GameState, menu: GoalMenu): void {
  const { choice, page, isDropping } = menu;
  const goals = listGoals(state);
  const goal = goals[choice];
  if (!goal) return;
  const right = (text: string, y: number, colour: string) => drawText(context, text, RIGHT - textWidth(text), y, colour);
  drawFrame(context, { panel: PAGE });
  drawTime(context, state.time);
  right(goals.length > GOAL_ROWS ? `Goals ${choice + 1}/${goals.length}` : 'Goals', PAGE.top + 3, UI.amber);
  context.fillStyle = UI.amber;
  context.fillRect(LEFT, RULE_Y, TEXT_WIDTH, 1);

  const first = Math.max(0, choice - GOAL_ROWS + 1);
  goals.slice(first, first + GOAL_ROWS).forEach(({ title, status }, i) => {
    const y = LIST_Y + i * LINE;
    const isChosen = first + i === choice;
    clicks.add({ left: LEFT, top: y - 2, width: TEXT_WIDTH, height: LINE }, { type: 'choose', choice: first + i });
    if (isChosen) drawText(context, '>', LEFT, y, UI.amber);
    drawText(context, title, LEFT + 10, y, isChosen ? UI.white : UI.grey);
    right(STATUS[status].label, y, STATUS[status].colour);
  });
  context.fillStyle = UI.grey;
  context.fillRect(LEFT, DETAILS_Y - 5, TEXT_WIDTH, 1);

  const pages = describeGoal(goal);
  (pages[page] ?? []).forEach(({ text, colour }, i) => drawText(context, text, LEFT, DETAILS_Y + i * LINE, colour));
  drawHints(context, clicks, goalHints(goal.status === 'open', pages.length), LEFT, HINT_Y, UI.grey);
  if (!isDropping) return;
  drawDialog(context, clicks, [
    { text: goal.title, colour: UI.white },
    { text: `You gave ${goal.asker.name} your word. Give up?`, colour: UI.white },
    { text: 'Esc to think again', colour: UI.white },
    { text: 'Enter to give up', colour: UI.grey },
  ]);
}
