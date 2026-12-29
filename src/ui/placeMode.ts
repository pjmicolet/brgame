import { visibleScene, type Action, type Direction, type Door, type GameState, type Scene } from '../sim/index.ts';
import { cameFrom, nameDoors, waysFrom, type Way } from './doors.ts';
import { createRoomPalette } from './palette.ts';
import { depthOf, doorsAcross, type Target } from './placeLayout.ts';
import { thingName } from './placeText.ts';
import { boundsOf, drawPlace, floorAt, marksOf, paintPlace, sizeAt, targetAt, type Mark, type PlaceView } from './placeView.ts';
import { SCREEN, STRIP_HEIGHT, WINDOW, type Box, type Point } from './screen.ts';
import { isWayOut, type Visits } from './visits.ts';

/** Pointing at things inside a place. It says what the player means to do; the scene does it. */

/** The sign to go back to the map, in the corner of the window. */
export const EXIT_SIGN: Box = { left: WINDOW.width - 45, top: 0, width: 45, height: STRIP_HEIGHT };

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
}

/** A way out of the room and where it is in the picture. */
export interface PlacedWay extends Way {
  mark: Mark;
  /** What shows of it, in pixels of the window. */
  box: Box;
}

const PERSON_HEIGHT = 0.86;

const EXIT_MARK: Mark = {
  point: { x: EXIT_SIGN.left + EXIT_SIGN.width / 2, y: 6 },
  top: EXIT_SIGN.height + 14,
};
/** Stands for the exit sign among the indexes of targets. */
const EXIT = -1;

export class PlaceMode {
  scene: Scene | null = null;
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

  /**
   * Catch up with the game. Coming into a room puts the pointer back in the middle. On the run it points at nothing
   * there until it is moved, as a key pressed once too often would go straight through the door behind it.
   */
  update(state: GameState, isRunning = false): void {
    const before = this.scene;
    this.from = cameFrom(state);
    this.scene = visibleScene(state, state.playerId);
    const { scene } = this;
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
    if (isElsewhere && isRunning) this.pointed = null;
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
    this.pointed = onExit ? EXIT : this.view && targetAt(this.view, at);
    return this.pointed !== before;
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

  /** Jump to the next thing from left to right, or back with -1. The exit comes last. On the run only doors count. */
  jump(by: 1 | -1, isRunning = false): boolean {
    this.isByMouse = false;
    const order = this.marks
      .map((mark, index) => ({ index, ...mark.point }))
      .sort((a, b) => a.x - b.x || a.y - b.y)
      .map(({ index }) => index)
      .filter((index) => !isRunning || this.isWay(index));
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
    const target = view.targets[pointed] as Target;
    const mark = this.marks[pointed] as Mark;
    if (target.type === 'door') {
      const { room } = target;
      const name = nameDoors(scene, this.from, visits).find(({ to }) => to === room)?.name ?? 'Doorway';
      return { label: name, action: { type: 'go', room }, mark };
    }
    const { kind, id } = target.thing;
    if (isWayOut(kind)) return { label: `${thingName(kind)}: go out`, action: { type: 'leave' }, mark };
    return { label: thingName(kind), action: { type: 'inspect', thing: id }, mark };
  }

  private isWay(index: number): boolean {
    const target = this.view?.targets[index];
    return target?.type === 'door' || (target?.type === 'thing' && isWayOut(target.thing.kind));
  }

  /** Which target a way out is, or null for one that is only a sign. */
  private targetOf(to: Door): number | null {
    const index = this.view?.targets.findIndex((target) => (target.type === 'door' ? target.room === to : to === 'outside' && isWayOut(target.thing.kind)));
    return index === undefined || index < 0 ? null : index;
  }

  /** Every way out of the room, in the order of `waysFrom`. */
  ways(state: GameState, visits: Visits): PlacedWay[] {
    const { view } = this;
    if (!view) return [];
    return waysFrom(state, visits).map((way) => {
      const index = this.targetOf(way.to);
      const [mark, box] = index === null ? [] : [this.marks[index], boundsOf(view, index)];
      return { ...way, mark: mark ?? EXIT_MARK, box: box ?? EXIT_SIGN };
    });
  }

  /** Draw someone in a doorway, behind whatever stands in front of it. `put` gets the middle, the feet and the height, on the screen. */
  drawInDoorway(target: Uint32Array, to: Door, put: (middle: number, feet: number, tall: number) => void): void {
    const { view, scene } = this;
    const index = this.targetOf(to);
    const slot = scene && doorsAcross(scene).find(({ room }) => room === to)?.slot;
    const box = view && index !== null && boundsOf(view, index);
    if (!view || !slot || !box) return;
    const z = depthOf(slot);
    const without = target.slice();
    put(WINDOW.left + box.left + Math.round(box.width / 2), Math.round(WINDOW.top + floorAt(z)) + 2, sizeAt(PERSON_HEIGHT, z));
    view.owners.forEach((owner, i) => {
      if (view.targets[owner]?.type !== 'thing') return;
      const at = (WINDOW.top + Math.floor(i / WINDOW.width)) * SCREEN.width + WINDOW.left + (i % WINDOW.width);
      target[at] = without[at] as number;
    });
  }

  /** Draw the place with one of its doors outlined, or none. */
  drawWay(target: Uint32Array, night: number, to: Door | null): void {
    this.forgetDrawing();
    this.drawLit(target, night, to === null ? null : this.targetOf(to));
  }

  /** Draw the place if anything changed since the last time. Returns whether it did. */
  draw(target: Uint32Array, night: number, showsPointed: boolean): boolean {
    return this.drawLit(target, night, showsPointed && this.pointed !== EXIT ? this.pointed : null);
  }

  private drawLit(target: Uint32Array, night: number, lit: number | null): boolean {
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
