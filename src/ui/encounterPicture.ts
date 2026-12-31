import type { Compass, Direction, EncounterView, KnownKiller } from '../sim/index.ts';
import { PERSON, standsFor } from './crowdLayout.ts';
import { isCrowd, type EncounterPage } from './encounterMenu.ts';
import { foesIn } from './fightText.ts';
import { figureSprite, type Figure } from './figureArt.ts';
import { drawInWindow } from './firstPerson.ts';
import { pack, type Palette } from './palette.ts';
import { SCREEN, WINDOW } from './screen.ts';
import { PORTRAIT } from './talkLayout.ts';
import { threatOn } from './threatText.ts';

/** The people in the picture of an encounter, and what is behind them in a fight. */

/** The middle of the gap between the two panels. */
const MIDDLE = WINDOW.left + 114;
const HORIZON = WINDOW.top + 62;

/** How tall people are and where their feet are in the picture, by how many steps away they stand. */
const PLACES = [
  { height: 104, feet: 118 },
  { height: 70, feet: 108 },
  { height: 50, feet: 96 },
  { height: 38, feet: 88 },
] as const;

const BACKED_OFF = { height: 80, feet: 112 } as const;
const LYING_FEET = 103;

/** Everything that decides how the picture looks, to know when to draw it again. */
export const pictureKey = ({ view, figure, screen, fighters }: EncounterPage): string =>
  fighters ? JSON.stringify([screen, figure, foesIn(fighters).map(({ id, doing, weapon }) => [id, doing === 'dead' || doing === 'fled' ? doing : '', weapon])]) :
  view && figure !== 'gone'
    ? JSON.stringify([screen, figure, view.otherId, view.stage, view.doing, view.attention, view.startled, view.weapon, view.distance, view.companions])
    : screen;

export function drawPeople(target: Uint32Array, page: EncounterPage, palette: Palette): void {
  if (isCrowd(page)) return drawCrowd(target, page, palette);
  const { figure, screen, fighters } = page;
  const [foe] = foesIn(fighters ?? []);
  const view = page.view && foe ? { ...page.view, weapon: foe.weapon, companions: [] } : page.view;
  if (!view || figure === 'gone') return;
  const isClose = view.stage !== 'spotted';
  const isDown = figure === 'body';
  const isBackingAway = view.startled === 'backs-off' && !isDown;
  const place = isBackingAway ? BACKED_OFF : (PLACES[isClose ? 0 : Math.min(view.distance, PLACES.length - 1)] as (typeof PLACES)[number]);
  const { height } = place;
  // Someone asleep lies above the line of text along the bottom.
  const feet = view.attention === 'asleep' ? Math.min(place.feet, LYING_FEET) : place.feet;
  // In a conversation their words are beside them.
  const middle = screen === 'talk' ? PORTRAIT.left + PORTRAIT.width / 2 : MIDDLE;
  const ground = WINDOW.top + feet;
  view.companions.forEach(({ sex, apparentAge, isKiller }, i) => {
    const side = i % 2 === 0 ? 1 : -1;
    const other = { id: view.otherId + 101 + i, sex, apparentAge, ...(isKiller && { isKiller }), pose: 'standing', weapon: null } as const;
    put(target, other, middle + Math.round(side * height * 0.24), ground - Math.round(height * 0.08), height * 0.85, palette);
  });
  put(target, figureOf(view, isDown), middle, ground, height, palette);
}

/** Someone running from the player, seen from behind. */
export const drawRunner = (target: Uint32Array, view: EncounterView, middle: number, feet: number, tall: number, palette: Palette): void =>
  put(target, { ...figureOf(view, false), pose: 'away' }, middle, feet, tall, palette);

/** The soldiers in the player's room, side by side. They take aim once they are after someone. Placeholder art. */
export function drawSoldiers(target: Uint32Array, ids: readonly number[], isAlarm: boolean, palette: Palette): void {
  ids.forEach((_, i) => {
    const figure = { id: SOLDIER_LOOK, sex: 'male', apparentAge: 25, pose: isAlarm ? 'threaten' : 'standing', weapon: 'crossbow' } as const;
    put(target, figure, lineUpMiddle(i, ids.length), WINDOW.top + SOLDIER.feet, SOLDIER.height, palette);
  });
}

/** All dressed alike. */
const SOLDIER_LOOK = 6;
const SOLDIER = { height: 72, feet: 100 } as const;

/** Where each of the killers stands when they are pointed out, across the picture. */
export const lineUpMiddle = (index: number, count: number): number =>
  WINDOW.left + Math.round((WINDOW.width * (index + 1)) / (count + 1));

/** The killers side by side, as they are shown to everyone before they leave. */
export function drawLineUp(target: Uint32Array, killers: readonly KnownKiller[], palette: Palette): void {
  drawFightBackdrop(target, 'inside');
  killers.forEach(({ id, sex, apparentAge }, i) => {
    const figure = { id, sex, apparentAge, isKiller: true, pose: 'standing', weapon: null } as const;
    put(target, figure, lineUpMiddle(i, killers.length), WINDOW.top + LINE_UP.feet, LINE_UP.height, palette);
  });
}

const LINE_UP = { height: 92, feet: 100 } as const;

/** Two or three opponents side by side, the dead on the ground and those who ran gone. */
function drawCrowd(target: Uint32Array, { fighters }: EncounterPage, palette: Palette): void {
  const foes = foesIn(fighters ?? []);
  standsFor(foes.length).forEach(({ person }, i) => {
    const { id, sex, apparentAge, isKiller, doing, weapon } = foes[i] as (typeof foes)[number];
    if (doing === 'fled') return;
    const middle = person.left + PERSON / 2;
    const look = { id, sex, apparentAge, ...(isKiller && { isKiller }), weapon: weapon === 'none' ? null : weapon } as const;
    if (doing === 'dead') return put(target, { ...look, pose: 'lying' }, middle, person.top + PERSON, 104, palette);
    // The placeholder figures are taller than the space, so their legs are behind the plate.
    const sprite = figureSprite({ ...look, pose: 'standing' });
    const box = { left: Math.round(middle - sprite.width / 2), top: person.top, width: sprite.width, height: sprite.height };
    drawInWindow(target, sprite, box, palette, 0);
  });
}

function figureOf(view: EncounterView, isDown: boolean): Figure {
  const { otherId: id, sex, apparentAge, isKiller, doing } = view;
  return { id, sex, apparentAge, ...(isKiller && { isKiller }), pose: isDown ? 'lying' : poseOf(view, doing), weapon: view.weapon === 'none' ? null : view.weapon };
}

function poseOf(view: EncounterView, doing: EncounterView['doing']): Figure['pose'] {
  const { attention, startled } = view;
  if (threatOn(view)) return 'threaten';
  if (attention === 'asleep' || doing === 'sleeping') return 'lying';
  if (attention === 'turned-away') return 'away';
  if (attention === 'busy') return 'busy';
  if (startled) return startled === 'backs-off' ? 'wary' : 'threaten';
  return doing === 'resting' || doing === 'eating' || doing === 'searching' ? 'low' : 'standing';
}

function put(target: Uint32Array, figure: Figure, middle: number, feet: number, tall: number, palette: Palette): void {
  const sprite = figureSprite(figure);
  const scale = tall / 112;
  const isLying = figure.pose === 'lying';
  const width = Math.round(sprite.width * scale * (isLying ? 0.75 : 1));
  // Someone on the ground is seen from low down.
  const height = Math.round(sprite.height * scale * (isLying ? 0.5 : 1));
  const box = { left: Math.round(middle - width / 2), top: Math.round(feet - height), width, height };
  drawInWindow(target, sprite, box, palette, 0);
}

const FACINGS: Readonly<Record<Compass, Direction>> = {
  north: 'north',
  'north-east': 'north',
  east: 'east',
  'south-east': 'east',
  south: 'south',
  'south-west': 'south',
  west: 'west',
  'north-west': 'west',
};

/** Which way to look to have them in the picture. */
export const facingOf = ({ view }: EncounterPage, now: Direction): Direction =>
  view?.direction ? FACINGS[view.direction] : now;

const DITHER = [0, 0.5, 0.75, 0.25] as const;
type Ramp = readonly [from: number, to: number];
const BACKDROPS: Readonly<Record<'outside' | 'inside', { wall: Ramp; floor: Ramp }>> = {
  outside: { wall: [0x080818, 0x583058], floor: [0x40284c, 0x100c20] },
  inside: { wall: [0x0c0810, 0x503428], floor: [0x483028, 0x140c10] },
};
const BANDS = 7;

/** Nowhere in particular: dark, cold and empty, so that nothing looks like exploring. */
export function drawFightBackdrop(target: Uint32Array, where: 'outside' | 'inside'): void {
  const { wall, floor } = BACKDROPS[where];
  const [walls, floors] = [bandsOf(wall), bandsOf(floor)];
  for (let y = WINDOW.top; y < WINDOW.top + WINDOW.height; y++) {
    for (let x = WINDOW.left; x < WINDOW.left + WINDOW.width; x++) {
      const isFloor = y >= HORIZON;
      const down = isFloor ? (y - HORIZON) / (WINDOW.top + WINDOW.height - HORIZON) : (y - WINDOW.top) / (HORIZON - WINDOW.top);
      // Lines that run together behind the opponent.
      const across = (x - MIDDLE) / (6 + (isFloor ? y - HORIZON : HORIZON - y) * 0.7);
      const isLine = isFloor && Math.abs(across - Math.round(across)) < 0.06;
      const dither = DITHER[(y & 1) * 2 + (x & 1)] as number;
      const band = Math.min(BANDS - 1, Math.floor(down * (BANDS - 1) + dither) + (isLine ? 1 : 0));
      target[y * SCREEN.width + x] = (isFloor ? floors : walls)[band] as number;
    }
  }
}

const bandsOf = ([from, to]: Ramp): number[] =>
  Array.from({ length: BANDS }, (_, i) => {
    const channel = (shift: number) => {
      const [a, b] = [(from >> shift) & 255, (to >> shift) & 255];
      return Math.round(a + ((b - a) * i) / (BANDS - 1)) << shift;
    };
    return pack(channel(16) | channel(8) | channel(0));
  });
