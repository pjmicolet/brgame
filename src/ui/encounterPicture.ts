import type { Compass, Direction, EncounterView } from '../sim/index.ts';
import type { EncounterPage } from './encounterMenu.ts';
import { figureSprite, type Figure } from './figureArt.ts';
import { drawInWindow } from './firstPerson.ts';
import type { Palette } from './palette.ts';
import { WINDOW } from './screen.ts';

/** The people in the picture of an encounter. */

/** The middle of the gap between the two panels. */
const MIDDLE = WINDOW.left + 114;

/** How tall people are and where their feet are, by how many steps away they stand. */
const PLACES = [
  { height: 104, feet: 126 },
  { height: 70, feet: 116 },
  { height: 50, feet: 104 },
  { height: 38, feet: 96 },
] as const;

/** Everything that decides how the picture looks, to know when to draw it again. */
export const pictureKey = ({ view, figure, screen }: EncounterPage): string =>
  view && figure !== 'gone'
    ? JSON.stringify([screen, figure, view.otherId, view.stage, view.doing, view.weapon, view.distance, view.companions])
    : screen;

export function drawPeople(target: Uint32Array, { view, figure }: EncounterPage, palette: Palette): void {
  if (!view || figure === 'gone') return;
  const isClose = view.stage !== 'spotted';
  const { height, feet } = PLACES[isClose ? 0 : Math.min(view.distance, PLACES.length - 1)] as (typeof PLACES)[number];
  const isDown = figure === 'body';
  view.companions.forEach(({ sex, apparentAge }, i) => {
    const side = i % 2 === 0 ? 1 : -1;
    const other = { id: view.otherId + 101 + i, sex, apparentAge, pose: 'standing', weapon: null } as const;
    put(target, other, MIDDLE + Math.round(side * height * 0.24), feet - Math.round(height * 0.08), height * 0.85, palette);
  });
  put(target, figureOf(view, isDown), MIDDLE, feet, height, palette);
}

function figureOf(view: EncounterView, isDown: boolean): Figure {
  const { otherId: id, sex, apparentAge, doing } = view;
  const pose =
    isDown || doing === 'sleeping'
      ? 'lying'
      : doing === 'resting' || doing === 'eating' || doing === 'searching'
        ? 'low'
        : view.stage === 'spotted'
          ? 'away'
          : 'standing';
  return { id, sex, apparentAge, pose, weapon: view.weapon === 'none' ? null : view.weapon };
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
