import type { Contestant, GameState } from '../sim/index.ts';
import type { Clicks } from './clicks.ts';
import { entriesOf, isDeciding, isUnanswered, unansweredHint, type EncounterMenu, type EncounterPage } from './encounterMenu.ts';
import { threatOn } from './threatText.ts';
import { describeLook, headingFor, IMPRESSIONS, TONE_COLOURS } from './encounterText.ts';
import { drawText } from './font.ts';
import { drawFrame, drawGlass } from './frame.ts';
import { wrapText } from './glyphs.ts';
import { drawLines, TEXT_TOP } from './groupTable.ts';
import { drawHints, WHOLE_SCREEN } from './hints.ts';
import { HINT_Y, TEXT_PANEL, WINDOW } from './screen.ts';
import { drawStrip } from './strip.ts';
import { LEFT, LINE, UI } from './style.ts';
import { hasRoomForHint, layoutTalk, placesInView, PORTRAIT, SPEECH, SPEECH_WIDTH, TALK_LINES } from './talkLayout.ts';

type Context = CanvasRenderingContext2D;

/** A conversation: who it is with, what they say, and what the player can say. */
export function drawTalk(context: Context, clicks: Clicks, state: GameState, player: Contestant, menu: EncounterMenu, blink: boolean): void {
  const page = menu.pages[menu.page] as EncounterPage;
  drawFrame(context, { picture: WINDOW, panel: TEXT_PANEL, ...accentFor(page) });
  drawStrip(context, state, player, { end: describeLook(page.view) });
  drawSpeech(context, page);
  drawImpression(context, page);

  const isChoosing = isDeciding(menu, state);
  if (!isChoosing) clicks.add(WHOLE_SCREEN, { type: 'press', key: 'Enter' });
  drawLines(context, page.lines.map(({ text, tone }) => ({ text, colour: TONE_COLOURS[tone] })));
  const layout = layoutTalk(page.lines.length, isChoosing ? entriesOf(state, false) : []);
  if (isChoosing) drawChoices(context, clicks, layout, menu.choice);
  const more = layout.height > TALK_LINES ? '   Tab: more' : '';
  const isWaiting = isUnanswered(menu, state);
  const hint = isWaiting ? unansweredHint(menu, state) + more : isChoosing ? `Up, down: choose   Enter: do it   P: flag${more}` : 'Enter: go on   P: flag';
  drawHints(context, clicks, hint, LEFT, HINT_Y, isWaiting ? (blink ? UI.white : UI.amber) : UI.grey);
}

/** How they look at the player, under their picture, to know before threatening them. */
function drawImpression(context: Context, { view }: EncounterPage): void {
  if (!view?.impression) return;
  const top = PORTRAIT.top + PORTRAIT.height - LINE - 3;
  drawGlass(context, { left: PORTRAIT.left, top, width: PORTRAIT.width, height: LINE + 3 });
  drawText(context, IMPRESSIONS[view.impression], PORTRAIT.left + 4, top + 2, view.impression === 'unimpressed' ? UI.white : UI.amber);
}

/** An amber edge for as long as someone stands there who is after the player, or threatens them. */
export const accentFor = ({ view, figure }: EncounterPage): { accent?: string } =>
  view?.accusation || (figure === 'there' && threatOn(view)) ? { accent: UI.amber } : {};

/** Under their last words, when the player has asked once too often. */
export const WARNING = 'That was a warning.';

function drawSpeech(context: Context, { view, speech }: EncounterPage): void {
  if (!speech) return;
  drawGlass(context, SPEECH);
  const left = SPEECH.left + 4;
  let y = SPEECH.top + 3;
  const write = (text: string, colour: string) => {
    for (const line of wrapText(text, SPEECH_WIDTH)) {
      drawText(context, line, left, y, colour);
      y += LINE;
    }
  };
  if (view) write(headingFor(view), UI.blue);
  y += 2;
  write(speech.says, UI.white);
  y += 3;
  if (speech.hint && hasRoomForHint(view ? headingFor(view) : '', speech)) write(speech.hint, UI.grey);
  if (speech.notice) write(speech.notice, UI.amber);
  if (speech.isWarning) write(WARNING, UI.amber);
}

function drawChoices(context: Context, clicks: Clicks, layout: ReturnType<typeof layoutTalk>, choice: number | null): void {
  for (const { x, y: down, width, lines, index } of placesInView(layout, choice ?? 0)) {
    const y = TEXT_TOP + down;
    const isChosen = index === choice;
    clicks.add({ left: x, top: y - 2, width, height: lines.length * LINE }, { type: 'choose', choice: index });
    if (isChosen) drawText(context, '>', x, y, UI.amber);
    lines.forEach((line, row) => drawText(context, line, x + 10, y + row * LINE, isChosen || choice === null ? UI.white : UI.grey));
  }
}
