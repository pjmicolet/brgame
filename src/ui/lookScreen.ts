import type { Contestant, Direction, GameState, VisibleSite } from '../sim/index.ts';
import { visibleSites } from '../sim/index.ts';
import { UI } from './box.ts';
import type { Clicks } from './clicks.ts';
import { pointerTo } from './firstPerson.ts';
import { drawText } from './font.ts';
import { drawCorner, drawFrame, drawGroup } from './frame.ts';
import { textWidth } from './glyphs.ts';
import { SITE_SPRITES } from './scenery.ts';
import { WINDOW, type Box } from './screen.ts';
import { isSamePlace } from './text.ts';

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
  drawFrame(context);
  // Clicking near an edge turns that way.
  const { left, top, width, height } = WINDOW;
  const edge = Math.round(width / 4);
  clicks.add({ left, top, width: edge, height }, { type: 'press', key: 'Left' });
  clicks.add({ left: left + width - edge, top, width: edge, height }, { type: 'press', key: 'Right' });
  const sites = visibleSites(state, player.id);
  const under = sites.find(({ position }) => isSamePlace(position, player.position));
  const way = `Facing ${facing}`;
  const corner = drawCorner(context, state, player, under ? [way, `At: ${LABELS[under.kind].toLowerCase()}`] : [way]);

  const beside = { left: 0, right: 0 };
  for (const site of sites) {
    if (!found.includes(site.id) || site === under) continue;
    const label = LABELS[site.kind];
    const pointer = pointerTo(site.position, SITE_SPRITES[site.kind], player.position, facing);
    if (pointer === 'left' || pointer === 'right') {
      drawTurnSign(context, label, pointer, beside[pointer]++, blink);
    } else {
      drawPointer(context, label, pointer.x, pointer.y, corner, blink);
    }
  }
  drawGroup(context, clicks, state, [{ name: 'You', contestant: player }], message, 'Left, right: turn   Esc: stop looking');
}

const SIGN_HEIGHT = 11;

function drawSign(context: Context, text: string, x: number, y: number): void {
  context.fillStyle = UI.black;
  context.fillRect(x, y, textWidth(text) + 6, SIGN_HEIGHT);
  drawText(context, text, x + 3, y + 2, UI.white);
}

/** A label and an arrow just above something in view, or on it if the corner is in the way. */
function drawPointer(context: Context, label: string, x: number, top: number, corner: Box, blink: boolean): void {
  const width = textWidth(label) + 6;
  const right = WINDOW.left + WINDOW.width;
  const left = Math.min(right - width - 1, Math.max(WINDOW.left + 1, Math.round(x - width / 2)));
  const ceiling = left <= corner.left + corner.width ? corner.top + corner.height : WINDOW.top;
  const tip = Math.max(ceiling + SIGN_HEIGHT + 9, top - 2) - (blink ? 1 : 0);
  drawSign(context, label, left, tip - 6 - SIGN_HEIGHT);
  context.fillStyle = UI.amber;
  for (let i = 0; i < 5; i++) context.fillRect(x - 4 + i, tip - 5 + i, 9 - i * 2, 1);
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
