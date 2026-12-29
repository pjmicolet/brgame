import type { Direction, RoomKind } from '../../sim/index.ts';
import { DIRECTIONS } from '../directions.ts';
import { isConfirmKey } from '../controls.ts';
import { figureSprite, type Figure } from '../figureArt.ts';
import { fitToWindow } from '../fitToWindow.ts';
import { drawText } from '../font.ts';
import { drawFrame, drawGlass } from '../frame.ts';
import { textWidth, wrapText } from '../glyphs.ts';
import { createRoomPalette } from '../palette.ts';
import { roomName, theRoom } from '../placeText.ts';
import { HINT_Y, SCREEN, STRIP_HEIGHT, TEXT_PANEL, WINDOW, type Box } from '../screen.ts';
import { LEFT, LINE, RIGHT, UI } from '../style.ts';
import { drawCrawl, type Standing, type Tile } from './crawlView.ts';
import { drawFloorMap } from './floorMap.ts';
import { furnitureView } from './furnitureArt.ts';
import { beside, Building, isSameSpot, spotKey, type Link, type Spot } from './grid.ts';
import { buildHospitalLook } from './hospitalLook.ts';
import { HOSPITAL } from './hospitalPlan.ts';
import { pictureOf, type Picture } from './picture.ts';
import { Stroller } from './stroller.ts';
import { Walker, type Move } from './walker.ts';

/** A prototype on a page of its own, at `?walk`: the hospital to walk through, without rules or recording. */

type IndoorKind = Exclude<RoomKind, 'outdoors'>;

const KEYS: Readonly<Record<string, Move>> = {
  ArrowUp: 'forward', KeyW: 'forward',
  ArrowDown: 'back', KeyS: 'back',
  ArrowLeft: 'turn-left', KeyA: 'turn-left',
  ArrowRight: 'turn-right', KeyD: 'turn-right',
  KeyQ: 'left', KeyE: 'right',
};

/** How far one sees well enough to draw it on the plan. */
const MAP_REACH = 7;
const FALL_OFF = [1, 1.35] as const;
/** After a pause, such as in another tab, time goes on from where it was. */
const LONGEST_FRAME = 100;
const MAP_BOX: Box = { left: SCREEN.width - WINDOW.left - 82, top: TEXT_PANEL.top + 3, width: 79, height: 81 };
const PERSON_HEIGHT = 0.6;

const STANDING: Figure = { id: 5, sex: 'female', apparentAge: 34, pose: 'standing', weapon: null };
const STROLLING: Figure = { id: 12, sex: 'male', apparentAge: 41, pose: 'standing', weapon: null };
const WAITS_AT: Spot = { level: 0, x: 0, y: 8 };

/** The game calls it just a corridor, but here there are two of them. */
const nameOf = (room: string): string => (room === 'front-corridor' ? 'Front corridor' : roomName(room as IndoorKind));

export function openWalk(parent: HTMLElement): void {
  const canvas = document.createElement('canvas');
  canvas.width = SCREEN.width;
  canvas.height = SCREEN.height;
  canvas.style.imageRendering = 'pixelated';
  parent.append(canvas);
  const fit = () => fitToWindow(canvas);
  fit();
  window.addEventListener('resize', fit);
  const context = canvas.getContext('2d');
  if (!context) throw new Error('This browser cannot draw on a canvas');

  const building = new Building(HOSPITAL);
  const look = buildHospitalLook(building, nameOf);
  const lookup = createRoomPalette(0);
  const walker: Walker = new Walker(building, HOSPITAL.start, (spot) => isSameSpot(spot, WAITS_AT) || stroller.isOn(spot));
  const stroller: Stroller = new Stroller(building, { level: 0, x: 3, y: 3 }, 'east', { level: 0, x: 7, y: 3 }, (spot) => walker.isOn(spot));
  const furniture = HOSPITAL.levels.map((_, level) => placeFurniture(building, level));
  const image = context.createImageData(SCREEN.width, SCREEN.height);
  const pixels = new Uint32Array(image.data.buffer);

  const seen = new Set<string>();
  let lookedFrom = '';
  /** What Enter had to say, until the player moves. */
  let answer: { text: string; from: string } | null = null;

  const stanceKey = () => `${spotKey(walker.here)}${walker.here.facing}`;

  window.addEventListener('keydown', (event) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const move = KEYS[event.code];
    if (move || isConfirmKey(event.code)) event.preventDefault();
    if (event.repeat) return;
    if (move) walker.press(move);
    else if (isConfirmKey(event.code) && !walker.isMoving) {
      const found = searchAhead(building, walker);
      if (found) answer = { text: found, from: stanceKey() };
    }
  });
  window.addEventListener('keyup', (event) => {
    const move = KEYS[event.code];
    if (move) walker.release(move);
  });
  window.addEventListener('blur', () => walker.letGo());

  let last = performance.now();
  const frame = (now: number) => {
    const ms = Math.min(LONGEST_FRAME, Math.max(0, now - last));
    last = now;
    walker.update(ms);
    stroller.update(ms);
    draw();
    requestAnimationFrame(frame);
  };

  function draw(): void {
    if (!context) return;
    const key = stanceKey();
    if (key !== lookedFrom) {
      lookedFrom = key;
      // For checks from outside the page.
      canvas.dataset.at = key;
      for (const spot of building.visibleFrom(walker.here, MAP_REACH)) seen.add(spotKey(spot));
    }
    if (answer && (walker.isMoving || answer.from !== key)) answer = null;
    for (const { link, edges } of look.doors) {
      const openness = walker.opennessOf(link);
      for (const edge of edges) edge.openness = openness;
    }

    const pose = walker.pose();
    const tiles = look.tiles[pose.level] as (Tile | null)[][];
    const people = peopleOn(pose.level, stroller, walker.here.facing);
    drawCrawl(pixels, lookup, {
      tileAt: (x, y) => tiles[y]?.[x] ?? null,
      fallOff: FALL_OFF[pose.level] ?? 1,
      standing: [...(furniture[pose.level] ?? []), ...people],
      plates: look.plates[pose.level] ?? [],
    }, pose);

    drawFrame(context, { picture: WINDOW, panel: TEXT_PANEL });
    context.putImageData(image, 0, 0, WINDOW.left, WINDOW.top, WINDOW.width, WINDOW.height);
    drawPlace(context, nameOf(building.roomAt({ ...pose, x: Math.floor(pose.x), y: Math.floor(pose.y) }) ?? ''), walker.here.facing);
    drawPanelText(context, describeAhead(building, walker, stroller), answer?.text ?? null);
    drawFloorMap(context, MAP_BOX, building, seen, walker.here);
  }

  requestAnimationFrame(frame);
}

function placeFurniture(building: Building, level: number): Standing[] {
  return building.plan.furniture
    .filter((thing) => thing.level === level)
    .map((thing) => {
      const { picture, width, height, above, isTall } = furnitureView(thing.kind);
      const back = isTall ? DIRECTIONS.find((side) => building.edgeAt(thing, side) === 'wall') : undefined;
      const aside = back ? beside({ level, x: 0, y: 0 }, back) : { x: 0, y: 0 };
      return { picture, width, height, above, x: thing.x + 0.5 + aside.x * 0.25, y: thing.y + 0.5 + aside.y * 0.25 };
    });
}

const figures = new Map<Figure, Picture>();
function figure(person: Figure): Picture {
  let picture = figures.get(person);
  if (!picture) figures.set(person, (picture = pictureOf(figureSprite(person))));
  return picture;
}
const LEAVING: Figure = { ...STROLLING, pose: 'away' };

function peopleOn(level: number, stroller: Stroller, facing: Direction): Standing[] {
  const upright = (picture: Picture, x: number, y: number, above = 0): Standing => {
    const { width, height } = picture.sizes[0] as Picture['sizes'][number];
    return { picture, x, y, above, standsOut: true, height: PERSON_HEIGHT, width: (PERSON_HEIGHT * width) / height };
  };
  const { x, y, lift, level: strollerLevel } = stroller.position();
  return [
    ...(level === WAITS_AT.level ? [upright(figure(STANDING), WAITS_AT.x + 0.5, WAITS_AT.y + 0.5)] : []),
    ...(level === strollerLevel ? [upright(figure(stroller.facing === facing ? LEAVING : STROLLING), x, y, lift)] : []),
  ];
}

/** What is right in front, and what can be done with it. */
function describeAhead(building: Building, walker: Walker, stroller: Stroller): { title: string; act: string } | null {
  const stance = walker.here;
  const edge = building.edgeAt(stance, stance.facing);
  if (edge === 'wall') return null;
  if (edge !== 'none' && edge.kind !== 'opening') return describeLink(building, stance, edge);
  const ahead = beside(stance, stance.facing);
  if (isSameSpot(ahead, WAITS_AT) || stroller.isOn(ahead)) return { title: 'Somebody', act: '' };
  const thing = building.furnitureAt(ahead);
  return thing ? { title: furnitureView(thing.kind).name, act: 'Enter: search' } : null;
}

function describeLink(building: Building, from: Spot, link: Link): { title: string; act: string } {
  switch (link.kind) {
    case 'outside':
      return { title: 'Way out', act: '' };
    case 'stairs':
      return { title: link.to && link.to.level > link.level ? 'Stairs down' : 'Stairs up', act: '' };
    default: {
      const isNear = isSameSpot(from, link);
      const to = building.roomAt(isNear ? beside(link, link.side) : link) as IndoorKind;
      return { title: `Door to ${to === 'front-corridor' ? 'the front corridor' : theRoom(to)}`, act: '' };
    }
  }
}

function searchAhead(building: Building, { stance }: Walker): string | null {
  const edge = building.edgeAt(stance, stance.facing);
  if (edge !== 'none' && edge !== 'wall' && edge.kind === 'outside') return 'This is only for trying out the inside.';
  const isOpen = edge === 'none' || (edge !== 'wall' && edge.kind === 'opening');
  return isOpen && building.furnitureAt(beside(stance, stance.facing)) ? 'There is nothing.' : null;
}

function drawPlace(context: CanvasRenderingContext2D, room: string, facing: Direction): void {
  drawGlass(context, { left: WINDOW.left, top: WINDOW.top, width: WINDOW.width, height: STRIP_HEIGHT });
  const compass = facing.charAt(0).toUpperCase() + facing.slice(1);
  drawText(context, room, LEFT, WINDOW.top + 3, UI.white);
  drawText(context, compass, RIGHT - textWidth(compass), WINDOW.top + 3, UI.white);
}

function drawPanelText(context: CanvasRenderingContext2D, ahead: { title: string; act: string } | null, answer: string | null): void {
  const width = MAP_BOX.left - LEFT - 6;
  let y = TEXT_PANEL.top + 4;
  if (ahead) {
    const line = ahead.act ? `${ahead.title} - ${ahead.act}` : ahead.title;
    for (const part of wrapText(line, width)) {
      drawText(context, part, LEFT, y, UI.white);
      y += LINE;
    }
  }
  if (answer) for (const part of wrapText(answer, width)) {
    drawText(context, part, LEFT, y, UI.amber);
    y += LINE;
  }
  drawText(context, 'Arrows: walk and turn', LEFT, HINT_Y - LINE, UI.grey);
  drawText(context, 'Q, E: step sideways', LEFT, HINT_Y, UI.grey);
}
