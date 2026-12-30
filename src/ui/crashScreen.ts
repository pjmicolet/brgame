import { Clicks, type KeyName } from './clicks.ts';
import { directionOf } from './controls.ts';
import { fitToWindow } from './fitToWindow.ts';
import { drawText } from './font.ts';
import { drawFrame } from './frame.ts';
import { wrapText } from './glyphs.ts';
import { drawHints } from './hints.ts';
import { HINT_Y, PAGE, SCREEN, toGamePixel } from './screen.ts';
import { drawChoices } from './storyScreens.ts';
import { LEFT, LINE, TEXT_WIDTH, UI } from './style.ts';

export type AfterCrash = 'go-on' | 'start-again';

export interface CrashScreen {
  isRecorded: boolean;
  /** Whether the run can be picked up again. */
  canGoOn: boolean;
  /** Offered only where recordings do not become files by themselves. */
  saveFile: (() => void) | null;
  choose: (choice: AfterCrash) => void;
}

const LABELS: Readonly<Record<AfterCrash, string>> = {
  'go-on': 'Go on from your last action',
  'start-again': 'Start again on the same island',
};

/**
 * Tell the player that the game broke, and take over all input. It has a canvas and listeners of
 * its own, because nothing else can be relied on any more.
 */
export function openCrashScreen({ isRecorded, canGoOn, saveFile, choose }: CrashScreen): void {
  const canvas = document.createElement('canvas');
  canvas.width = SCREEN.width;
  canvas.height = SCREEN.height;
  canvas.style.imageRendering = 'pixelated';
  canvas.style.zIndex = '1';
  document.body.append(canvas);
  const fit = () => fitToWindow(canvas);
  fit();
  window.addEventListener('resize', fit);
  const context = canvas.getContext('2d');

  const choices: AfterCrash[] = canGoOn ? ['go-on', 'start-again'] : ['start-again'];
  let choice = 0;
  const clicks = new Clicks();
  const draw = () => {
    if (!context) return;
    clicks.clear();
    drawFrame(context, { panel: PAGE });
    let y = 60;
    drawText(context, 'The game hit a problem', LEFT, y, UI.amber);
    y += LINE + 6;
    const recorded = isRecorded ? 'What happened has been recorded.' : 'It could not be recorded.';
    const run = canGoOn ? 'Your run is safe.' : 'This run cannot go on.';
    for (const line of wrapText(`It had to stop. ${recorded} ${run}`, TEXT_WIDTH)) {
      drawText(context, line, LEFT, y, UI.white);
      y += LINE;
    }
    drawChoices(context, clicks, choices.map((name) => LABELS[name]), choice, y + 8);
    if (!saveFile) return;
    drawText(context, 'Send the saved file to whoever gave you the link.', LEFT, HINT_Y - LINE - 4, UI.white);
    drawHints(context, clicks, 'X: save it to a file', LEFT, HINT_Y, UI.grey);
  };
  const press = (key: KeyName) => {
    if (key === 'X') saveFile?.();
    else choose(choices[choice] as AfterCrash);
  };

  window.addEventListener(
    'keydown',
    (event) => {
      event.stopImmediatePropagation();
      if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
      if (directionOf(event.code)) {
        choice = (choice + 1) % choices.length;
        draw();
      } else if (event.code === 'Enter' || event.code === 'NumpadEnter' || event.code === 'Space') {
        press('Enter');
      } else if (event.key.toUpperCase() === 'X') {
        press('X');
      }
    },
    { capture: true },
  );
  const clickAt = (event: PointerEvent) => clicks.at(toGamePixel(canvas.getBoundingClientRect(), event));
  canvas.addEventListener('pointermove', (event) => {
    canvas.style.cursor = clickAt(event) ? 'pointer' : 'default';
  });
  canvas.addEventListener('pointerdown', (event) => {
    const click = event.button === 0 ? clickAt(event) : null;
    if (click?.type === 'press') press(click.key);
    if (click?.type !== 'choose') return;
    choice = click.choice;
    press('Enter');
  });
  draw();
}
