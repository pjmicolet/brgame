import type { Contestant, Direction, GameState, VisibleSite } from '../sim/index.ts';
import { CONFIG, visibleSites } from '../sim/index.ts';
import type { Clicks } from './clicks.ts';
import { pointerTo } from './firstPerson.ts';
import { drawText } from './font.ts';
import { drawFrame } from './frame.ts';
import { textWidth } from './glyphs.ts';
import { drawGroup, drawLines } from './groupTable.ts';
import { drawHints } from './hints.ts';
import { SITE_SPRITES } from './scenery.ts';
import { HINT_Y, TEXT_PANEL, WINDOW } from './screen.ts';
import { drawStrip } from './strip.ts';
import { LEFT, PANEL, UI } from './style.ts';
import { isSamePlace } from './text.ts';
import { largeArt } from './largeArt.ts';
import { LARGE_WORDS, perLargeKind } from './largeWords.ts';

type Context = CanvasRenderingContext2D;

/** Looking around from the player's tile. The picture itself is drawn by `drawFirstPerson`. */
export interface LookMenu {
  type: 'look';
  facing: Direction;
  /** Places that came to light in this look. */
  found: readonly number[];
}

const LABELS: Readonly<Record<VisibleSite['kind'], string>> = {
  lot: 'Building',
  base: 'The base',
  cache: 'Hidden cache',
  food: 'Food supply',
  ...perLargeKind((kind) => LARGE_WORDS[kind].name),
};

export function drawLook(
  context: Context,
  clicks: Clicks,
  state: GameState,
  player: Contestant,
  { facing, found }: LookMenu,
  message: readonly string[],
  blink: boolean,
): void {
  drawFrame(context, { picture: WINDOW, panel: TEXT_PANEL });
  // Clicking near an edge turns that way.
  const { left, top, width, height } = WINDOW;
  const edge = Math.round(width / 4);
  clicks.add({ left, top, width: edge, height }, { type: 'press', key: 'Left' });
  clicks.add({ left: left + width - edge, top, width: edge, height }, { type: 'press', key: 'Right' });
  const sites = visibleSites(state, player.id);
  const under = sites.find(({ position }) => isSamePlace(position, player.position));
  const at = under ? { end: `At: ${LABELS[under.kind].toLowerCase()}` } : {};
  const ceiling = drawStrip(context, state, player, { about: `Facing ${facing}`, ...at });

  const beside = { left: 0, right: 0 };
  for (const site of sites) {
    // A large place is named whenever it is near enough to be seen, and not only when it comes to light.
    const steps = Math.abs(site.position.x - player.position.x) + Math.abs(site.position.y - player.position.y);
    const large = largeArt(site.kind);
    const isNearLarge = large !== null && steps <= CONFIG.sites.largeSeenFrom;
    if ((!found.includes(site.id) && !isNearLarge) || site === under) continue;
    const label = LABELS[site.kind];
    const pointer = pointerTo(site.position, SITE_SPRITES[site.kind], player.position, facing);
    if (pointer === 'left' || pointer === 'right') {
      drawTurnSign(context, label, pointer, beside[pointer]++, blink);
    } else if (large?.sign === 'below') {
      drawSignBelow(context, label, pointer.x, pointer.foot, blink);
    } else {
      drawPointer(context, label, pointer.x, pointer.y, ceiling, blink);
    }
  }
  drawLines(context, message);
  drawGroup(context, clicks, state, { contestant: player }, blink);
  drawHints(context, clicks, 'Left, right: turn   Esc: stop looking', LEFT, HINT_Y, UI.grey);
}

const SIGN_HEIGHT = 11;

function drawSign(context: Context, text: string, x: number, y: number): void {
  context.fillStyle = PANEL.label;
  context.fillRect(x, y, textWidth(text) + 6, SIGN_HEIGHT);
  drawText(context, text, x + 3, y + 2, UI.white);
}

/** A label and an arrow just above something in view, or on it if there is no room. */
function drawPointer(context: Context, label: string, x: number, top: number, ceiling: number, blink: boolean): void {
  const width = textWidth(label) + 6;
  const right = WINDOW.left + WINDOW.width;
  const left = Math.min(right - width - 1, Math.max(WINDOW.left + 1, Math.round(x - width / 2)));
  const tip = Math.max(ceiling + SIGN_HEIGHT + 9, top - 2) - (blink ? 1 : 0);
  drawSign(context, label, left, tip - 6 - SIGN_HEIGHT);
  context.fillStyle = UI.amber;
  for (let i = 0; i < 5; i++) context.fillRect(x - 4 + i, tip - 5 + i, 9 - i * 2, 1);
}

/** A label and an arrow just under something in view, or on its lower edge if there is no room. */
function drawSignBelow(context: Context, label: string, x: number, foot: number, blink: boolean): void {
  const width = textWidth(label) + 6;
  const right = WINDOW.left + WINDOW.width;
  const left = Math.min(right - width - 1, Math.max(WINDOW.left + 1, Math.round(x - width / 2)));
  const tip = Math.min(WINDOW.top + WINDOW.height - SIGN_HEIGHT - 7, foot + 2) + (blink ? 1 : 0);
  drawSign(context, label, left, tip + 6);
  context.fillStyle = UI.amber;
  for (let i = 0; i < 5; i++) context.fillRect(x - i, tip + i, i * 2 + 1, 1);
}

/** A label at the edge of the view, on the side to turn to. */
function drawTurnSign(context: Context, label: string, side: 'left' | 'right', row: number, blink: boolean): void {
  const y = WINDOW.top + 74 + row * (SIGN_HEIGHT + 2);
  const nudge = blink ? 1 : 0;
  const edge = side === 'left' ? WINDOW.left + 3 - nudge : WINDOW.left + WINDOW.width - 4 + nudge;
  const inward = side === 'left' ? 1 : -1;
  context.fillStyle = UI.amber;
  for (let i = 0; i < 5; i++) context.fillRect(edge + i * inward, y + 5 - i, 1, i * 2 + 1);
  const x = side === 'left' ? WINDOW.left + 11 : WINDOW.left + WINDOW.width - 11 - textWidth(label) - 6;
  drawSign(context, label, x, y);
}
