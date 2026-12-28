import { SCENARIOS } from '../sim/index.ts';
import type { Clicks } from './clicks.ts';
import { drawText } from './font.ts';
import { drawFrame } from './frame.ts';
import { textWidth } from './glyphs.ts';
import { drawHints } from './hints.ts';
import { layoutTag, SCENARIO_HINTS, SCENARIO_ROWS, TAG, type ScenarioMenu, type ScenarioTag } from './scenarioMenu.ts';
import { HINT_Y, PAGE, SCREEN } from './screen.ts';
import { LEFT, LINE, RIGHT, STEEL, TEXT_WIDTH, UI } from './style.ts';
import { tinyWidth } from './tinyGlyphs.ts';
import { drawTinyText } from './tinyText.ts';

type Context = CanvasRenderingContext2D;

export function drawScenarios(context: Context, clicks: Clicks, { choice, first, seed, notice }: ScenarioMenu): void {
  clicks.clear();
  drawFrame(context, { panel: PAGE });
  let y = PAGE.top + 4;
  drawText(context, 'Start in a situation', LEFT, y, UI.amber);
  if (seed === null) {
    const island = 'Random island';
    drawText(context, island, RIGHT - textWidth(island), y, UI.grey);
  } else {
    const island = `Island ${seed}, I: random`;
    drawHints(context, clicks, island, RIGHT - textWidth(island), y, UI.grey);
  }
  context.fillStyle = UI.amber;
  context.fillRect(LEFT, y + 10, TEXT_WIDTH, 1);
  y += LINE + 3;
  drawText(context, notice, LEFT, y, UI.red);

  y += LINE + 1;
  SCENARIOS.slice(first, first + SCENARIO_ROWS).forEach(({ label }, i) => {
    const row = y + i * LINE;
    const index = first + i;
    const isChosen = index === choice;
    clicks.add({ left: LEFT, top: row - 2, width: TEXT_WIDTH, height: LINE }, { type: 'choose', choice: index });
    if (isChosen) drawText(context, '>', LEFT, row, UI.amber);
    drawText(context, label, LEFT + 10, row, isChosen ? UI.white : UI.grey);
  });
  drawHints(context, clicks, SCENARIO_HINTS, LEFT, HINT_Y, UI.grey);
  const count = `${choice + 1}/${SCENARIOS.length}`;
  drawText(context, count, RIGHT - textWidth(count), HINT_Y, UI.amber);
}

/** Along the bottom edge of the frame, where no screen has anything. */
export function drawScenarioTag(context: Context, clicks: Clicks, tag: ScenarioTag, canClick: boolean): void {
  const { name, keys } = layoutTag(tag);
  context.fillStyle = STEEL.outline;
  context.fillRect(TAG.left - 2, TAG.top, SCREEN.width - (TAG.left - 2) * 2, TAG.height);
  drawTinyText(context, name, TAG.left, TAG.top, UI.grey);
  for (const { text, key, x } of keys) {
    drawTinyText(context, text, x, TAG.top, STEEL.light);
    if (canClick) clicks.add({ left: x - 2, top: TAG.top, width: tinyWidth(text) + 4, height: TAG.height }, { type: 'press', key });
  }
}
