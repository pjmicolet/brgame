import { clockAt, type Contestant, type GameState, type Ticks } from '../sim/index.ts';
import { zoneStatus } from './danger.ts';
import { drawText } from './font.ts';
import { drawGlass } from './frame.ts';
import { textWidth } from './glyphs.ts';
import { STRIP_HEIGHT, WINDOW } from './screen.ts';
import { LEFT, PANEL, RIGHT, UI } from './style.ts';
import { clockLine, quadrantName, ZONE_WARNINGS } from './text.ts';

type Context = CanvasRenderingContext2D;

const TEXT_Y = WINDOW.top + 3;
const STRIP = { left: WINDOW.left, top: WINDOW.top, width: WINDOW.width, height: STRIP_HEIGHT } as const;

export interface StripExtras {
  /** What to say after the area, such as the name of a room. */
  about?: string;
  /** At the right end. */
  end?: string;
  /** Pixels at the right end that are taken by something else. */
  taken?: number;
  isAlarm?: boolean;
}

/**
 * Time and place, in the same spot on every screen, with a warning about danger zones: at the
 * right end, or under the strip if that is taken. Returns how far down it all reaches.
 */
export function drawStrip(context: Context, state: GameState, player: Contestant, extras: StripExtras = {}): number {
  const { about, end, taken = 0, isAlarm = false } = extras;
  if (isAlarm) {
    context.fillStyle = PANEL.alarm;
    context.fillRect(STRIP.left, STRIP.top, STRIP.width, STRIP.height);
  } else {
    drawGlass(context, { ...STRIP, width: STRIP.width - taken });
  }
  const x = drawText(context, quadrantName(player.position), drawTime(context, state.time), TEXT_Y, UI.white) + 7;
  if (about) drawText(context, about, x, TEXT_Y, UI.white);
  if (end) drawText(context, end, RIGHT - textWidth(end), TEXT_Y, UI.white);

  const bottom = STRIP.top + STRIP.height;
  const warning = ZONE_WARNINGS[zoneStatus(state, player.position)];
  if (!warning) return bottom;
  const width = textWidth(warning) + 8;
  const isUnder = Boolean(end) || taken > 0;
  const [left, top] = isUnder ? [STRIP.left, bottom] : [STRIP.left + STRIP.width - width, STRIP.top];
  context.fillStyle = UI.amber;
  context.fillRect(left, top, width, isUnder ? 11 : STRIP_HEIGHT);
  drawText(context, warning, left + 4, top + (isUnder ? 2 : 3), UI.black);
  return isUnder ? bottom + 11 : bottom;
}

/** Such as "Day 2  14:05" and a sun, where the strip has it. Returns the x position to go on from. */
export function drawTime(context: Context, time: Ticks): number {
  const x = drawText(context, clockLine(time), LEFT, TEXT_Y, UI.white) + 5;
  drawSkyIcon(context, x, TEXT_Y, clockAt(time).isNight);
  return x + 14;
}

const SUN = ['...#...', '.#...#.', '..###..', '#.###.#', '..###..', '.#...#.', '...#...'];
const MOON = ['..###..', '.##....', '##.....', '##.....', '##.....', '.##...#', '..####.'];

function drawSkyIcon(context: Context, x: number, y: number, isNight: boolean): void {
  context.fillStyle = isNight ? UI.blue : UI.amber;
  (isNight ? MOON : SUN).forEach((row, down) => {
    for (let across = 0; across < row.length; across++) {
      if (row[across] === '#') context.fillRect(x + across, y + down, 1, 1);
    }
  });
}
