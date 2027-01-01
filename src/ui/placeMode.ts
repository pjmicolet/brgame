import { searchAroundView, visibleScene, walkView, type Action, type Direction, type GameState, type Scene, type SearchAroundView } from '../sim/index.ts';
import { cameFrom, nameDoors } from './doors.ts';
import { textWidth } from './glyphs.ts';
import { createRoomPalette } from './palette.ts';
import type { Target } from './placeLayout.ts';
import { thingName } from './placeText.ts';
import { drawPlace, marksOf, paintPlace, targetAt, type Mark, type PlaceView } from './placeView.ts';
import { STRIP_HEIGHT, WINDOW, type Box, type Point } from './screen.ts';
import { formatDuration } from './text.ts';
import { isWayOut, type Visits } from './visits.ts';

/** Pointing at things inside a house or other small place. It says what the player means to do; the scene does it. */

/** The sign to go back to the map, in the corner of the window. */
export const EXIT_SIGN: Box = { left: WINDOW.width - 45, top: 0, width: 45, height: STRIP_HEIGHT };

/** Outdoors, a sign at the foot of the window to search the whole spot in one go. */
export const AROUND_KEY = 'Q';

export function aroundSign({ longest }: SearchAroundView) {
  const text = 'Search all';
  const time = `up to ${formatDuration(longest)}`;
  const width = textWidth(AROUND_KEY) + textWidth(text) + textWidth(time) + 20;
  const box: Box = { left: Math.floor((WINDOW.width - width) / 2), top: WINDOW.height - 11, width, height: 11 };
  return { text, time, box };
}

const START: Point = { x: WINDOW.width / 2, y: 72 };
/** Pixels per second, at first and once a key has been held for a moment. */
const SLOWEST = 50;
const FASTEST = 190;
const SPEED_UP_MS = 350;

const OFFSETS: Readonly<Record<Direction, Point>> = {
  north: { x: 0, y: -1 },
  east: { x: 1, y: 0 },
  south: { x: 0, y: 1 },
  west: { x: -1, y: 0 },
};

export interface Choice {
  label: string;
  action: Action;
  /** Where to put the label. In pixels of the window. */
  mark: Mark;
  /** The player has been through it themselves, so it can't be searched again. */
  isSearched?: boolean;
}

const EXIT_MARK: Mark = {
  point: { x: EXIT_SIGN.left + EXIT_SIGN.width / 2, y: 6 },
  top: EXIT_SIGN.height + 14,
};
/** Stand for the signs among the indexes of targets. */
const EXIT = -1;
const AROUND = -2;

export class PlaceMode {
  scene: Scene | null = null;
  /** Set while there is more than one thing here to search in one go. */
  around: SearchAroundView | null = null;
  /** Where the pointer is, in pixels of the window. */
  pointer: Point = START;
  /** Where the mouse was last seen, and whether it moved the pointer last. */
  private mouse: Point | null = null;
  private isByMouse = false;
  private view: PlaceView | null = null;
  private marks: readonly Mark[] = [];
  private from: number | null = null;
  private seen = '';
  private pointed: number | null = null;
  private heldFor = 0;
  private drawn = '';
  private colours = createRoomPalette(0);
  private night = 0;

  /** For each pixel of the picture, which thing shows there. */
  get owners(): Uint8Array | null {
    return this.view?.owners ?? null;
  }

  /** Catch up with the game. Coming into a room puts the pointer back in the middle. */
  update(state: GameState): void {
    const before = this.scene;
    this.from = cameFrom(state);
    // A place that is walked through has screens of its own.
    this.scene = walkView(state) ? null : visibleScene(state, state.playerId);
    const { scene } = this;
    const around = scene && searchAroundView(state);
    this.around = around && around.things.length > 1 ? around : null;
    const seen = scene ? JSON.stringify(scene) : '';
    if (seen === this.seen) return;
    this.seen = seen;
    this.drawn = '';
    this.view = scene && paintPlace(scene);
    this.marks = this.view ? marksOf(this.view) : [];
    const isElsewhere = before?.place !== scene?.place || before?.room !== scene?.room;
    if (isElsewhere) {
      this.pointer = this.isByMouse && this.mouse ? this.mouse : START;
    }
    this.point(this.pointer);
  }

  /** Go where the mouse is. Nothing happens if the mouse did not move, so keys can take over. */
  followMouse(mouse: Point): boolean {
    if (mouse.x === this.mouse?.x && mouse.y === this.mouse.y) return false;
    this.mouse = mouse;
    this.isByMouse = true;
    return this.point(mouse);
  }

  /** Returns whether something else is pointed at now. */
  point({ x, y }: Point): boolean {
    this.pointer = {
      x: Math.min(WINDOW.width - 1, Math.max(0, x)),
      y: Math.min(WINDOW.height - 1, Math.max(0, y)),
    };
    const before = this.pointed;
    const at = { x: Math.floor(this.pointer.x), y: Math.floor(this.pointer.y) };
    const onExit = this.scene?.canLeave === true && at.x >= EXIT_SIGN.left && at.y < EXIT_SIGN.top + EXIT_SIGN.height;
    if (onExit) this.pointed = EXIT;
    else if (this.isOnAroundSign(at)) this.pointed = AROUND;
    else this.pointed = this.view && targetAt(this.view, at);
    return this.pointed !== before;
  }

  private isOnAroundSign({ x, y }: Point): boolean {
    if (!this.around) return false;
    const { left, top, width, height } = aroundSign(this.around).box;
    return x >= left && x < left + width && y >= top && y < top + height;
  }

  /** Move by keys: slowly at first, for small things, then faster. */
  steer(directions: readonly Direction[], delta: number): boolean {
    if (directions.length === 0) {
      this.heldFor = 0;
      return false;
    }
    this.isByMouse = false;
    const isFirst = this.heldFor === 0;
    this.heldFor += delta;
    const speed = SLOWEST + (FASTEST - SLOWEST) * Math.min(1, this.heldFor / SPEED_UP_MS);
    const distance = isFirst ? 2 : (speed * delta) / 1000;
    let { x, y } = this.pointer;
    for (const direction of directions) {
      x += OFFSETS[direction].x * distance;
      y += OFFSETS[direction].y * distance;
    }
    return this.point({ x, y });
  }

  /** Jump to the next thing from left to right, or back with -1. The exit comes last. */
  jump(by: 1 | -1): boolean {
    this.isByMouse = false;
    const order = this.marks
      .map((mark, index) => ({ index, ...mark.point }))
      .sort((a, b) => a.x - b.x || a.y - b.y)
      .map(({ index }) => index);
    if (this.scene?.canLeave) order.push(EXIT);
    if (order.length === 0) return false;
    const from = this.pointed === null ? -1 : order.indexOf(this.pointed);
    const next = from < 0 && by < 0 ? order.length - 1 : (from + by + order.length) % order.length;
    const index = order[next] as number;
    return this.point(index === EXIT ? EXIT_MARK.point : (this.marks[index] as Mark).point);
  }

  /** What is pointed at, and what using it does. */
  choice(visits: Visits): Choice | null {
    const { scene, pointed, view } = this;
    if (!scene || !view || pointed === null) return null;
    if (pointed === EXIT) return { label: 'Back to the map', action: { type: 'leave' }, mark: EXIT_MARK };
    if (pointed === AROUND) {
      if (!this.around) return null;
      const { left, top, width } = aroundSign(this.around).box;
      const mark = { point: { x: left + Math.floor(width / 2), y: top + 5 }, top };
      return { label: 'Search all', action: { type: 'search-around' }, mark };
    }
    const target = view.targets[pointed] as Target;
    const mark = this.marks[pointed] as Mark;
    if (target.type === 'door') {
      const { room } = target;
      const name = nameDoors(scene, this.from, visits).find(({ to }) => to === room)?.name ?? 'Doorway';
      return { label: name, action: { type: 'go', room }, mark };
    }
    const { kind, id } = target.thing;
    if (isWayOut(kind)) return { label: `${thingName(kind)}: go out`, action: { type: 'leave' }, mark };
    return { label: thingName(kind), action: { type: 'inspect', thing: id }, mark, isSearched: target.thing.isSearched };
  }

  /** The door the player came in by, for a mark on it. */
  backMark(): Mark | null {
    const index = this.view?.targets.findIndex((target) => target.type === 'door' && target.room === this.from) ?? -1;
    return this.marks[index] ?? null;
  }

  /** Draw the place if anything changed since the last time. Returns whether it did. */
  draw(target: Uint32Array, night: number, showsPointed: boolean): boolean {
    const lit = showsPointed && this.pointed !== EXIT && this.pointed !== AROUND ? this.pointed : null;
    if (!this.view) return false;
    const key = `${night}/${lit}`;
    if (key === this.drawn) return false;
    this.drawn = key;
    if (night !== this.night) this.colours = createRoomPalette(night);
    this.night = night;
    drawPlace(target, this.view, this.colours, night, lit);
    return true;
  }

  /** Something else was drawn over it. */
  forgetDrawing(): void {
    this.drawn = '';
  }
}
