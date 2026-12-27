import { drawBox, LEFT, LINE, RIGHT, UI } from './box.ts';
import type { Clicks } from './clicks.ts';
import { drawText } from './font.ts';
import { drawFrame, TABLE_TOP } from './frame.ts';
import { textWidth, wrapText } from './glyphs.ts';
import { drawHints } from './hints.ts';
import { SCREEN } from './screen.ts';
import { drawChoices } from './storyScreens.ts';
import { clockLine } from './text.ts';
import type { Ticks } from '../sim/index.ts';

type Context = CanvasRenderingContext2D;

/** Shown when the page opens and there is an unfinished run in the browser. */
export interface ResumeMenu {
  type: 'resume';
  seed: number;
  /** Actions in the recording, and the game time it got to. */
  actions: number;
  time: Ticks;
  stage:
    | { type: 'offer'; choice: number }
    | { type: 'playing'; done: number }
    /** It no longer plays back as it was. `matched` is how many actions still did. */
    | { type: 'changed'; matched: number; choice: number };
}

export const RESUME_CHOICES = {
  offer: ['Go on with it', 'Start a new run'],
  changed: ['Start again on the same island', 'Go to a new island'],
} as const;

export function drawResume(context: Context, clicks: Clicks, { seed, actions, time, stage }: ResumeMenu, canSave: boolean): void {
  drawFrame(context);
  drawBox(context, 0, TABLE_TOP, SCREEN.width, SCREEN.height - TABLE_TOP);
  const island = `Island ${seed}`;
  drawText(context, island, RIGHT - textWidth(island), SCREEN.height - 15, UI.grey);
  let y = TABLE_TOP + 9;
  const write = (text: string) => {
    for (const line of wrapText(text, RIGHT - LEFT)) {
      drawText(context, line, LEFT, y, UI.white);
      y += LINE;
    }
  };
  if (stage.type === 'offer') {
    write(`You left a run unfinished. ${clockLine(time)}.`);
    drawChoices(context, clicks, RESUME_CHOICES.offer, stage.choice, y + 7);
  } else if (stage.type === 'playing') {
    write('Playing it back to where you were.');
    const width = RIGHT - LEFT;
    context.fillStyle = UI.empty;
    context.fillRect(LEFT, y + 7, width, 5);
    context.fillStyle = UI.green;
    context.fillRect(LEFT, y + 7, Math.round((width * stage.done) / Math.max(1, actions)), 5);
  } else {
    write(
      `The rules of the game have changed since, and this run does not play back the same after action ${stage.matched} of ${actions}. ` +
        'You cannot go on with it. The recording is kept.',
    );
    drawChoices(context, clicks, RESUME_CHOICES.changed, stage.choice, y + 3);
    if (canSave) drawHints(context, clicks, 'X: save it to a file', LEFT, SCREEN.height - 15, UI.grey);
  }
}
