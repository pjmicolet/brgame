import type { Clicks } from './clicks.ts';
import { drawText } from './font.ts';
import { drawFrame } from './frame.ts';
import { textWidth } from './glyphs.ts';
import { drawHints } from './hints.ts';
import {
  CATEGORY_HINTS,
  layoutTag,
  menuRows,
  menuTitle,
  SCENARIO_HINTS,
  TAG,
  type ScenarioMenu,
  type ScenarioTag,
} from './scenarioMenu.ts';
import { HINT_Y, PAGE, SCREEN } from './screen.ts';
import { LEFT, LINE, RIGHT, STEEL, TEXT_WIDTH, UI } from './style.ts';
import { tinyWidth } from './tinyGlyphs.ts';
import { drawTinyText } from './tinyText.ts';

type Context = CanvasRenderingContext2D;

export function drawScenarios(context: Context, clicks: Clicks, menu: ScenarioMenu): void {
  const { opened, choice, seed, notice } = menu;
  clicks.clear();
  drawFrame(context, { panel: PAGE });
  let y = PAGE.top + 4;
  drawText(context, menuTitle(menu), LEFT, y, UI.amber);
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
  const rows = menuRows(menu);
  for (const item of rows) {
    if ('heading' in item) {
      drawText(context, item.heading, LEFT, y, UI.blue);
    } else {
      const isChosen = item.choice === choice;
      const colour = isChosen ? UI.white : UI.grey;
      clicks.add({ left: LEFT, top: y - 2, width: TEXT_WIDTH, height: LINE }, { type: 'choose', choice: item.choice });
      if (isChosen) drawText(context, '>', LEFT, y, UI.amber);
      drawText(context, item.label, LEFT + 10, y, colour);
      if (item.count !== null) drawText(context, `${item.count}`, RIGHT - textWidth(`${item.count}`), y, colour);
    }
    y += LINE;
  }
  drawHints(context, clicks, opened ? SCENARIO_HINTS : CATEGORY_HINTS, LEFT, HINT_Y, UI.grey);
  const length = rows.filter((item) => !('heading' in item)).length;
  const count = `${choice + 1}/${length}`;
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
