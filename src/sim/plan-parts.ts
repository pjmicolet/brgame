import type { Direction, GridSpot, PlanFurniture, PlanLink, ThingKind } from './types.ts';

/** What the plans of large places are written with. */

/** What each piece of furniture is to someone who searches it, or null if there is nothing to look through. */
export const LARGE_FURNITURE = {
  barricade: null,
  boiler: null,
  cabinet: 'cabinet',
  chairs: null,
  counter: 'counter',
  crate: 'crate',
  curtain: 'curtain',
  desk: 'desk',
  drip: null,
  'fallen-bed': 'bed',
  files: 'drawers',
  'hospital-bed': 'bed',
  'operating-table': 'table',
  sacks: 'sacks',
  shelf: 'shelf',
  sink: 'sink',
  slab: 'table',
  sofa: 'sofa',
  table: 'table',
  trolley: 'table',
  wheelchair: null,
  'x-ray-machine': null,
} as const satisfies Record<string, ThingKind | null>;

type LargeFurniture = keyof typeof LARGE_FURNITURE;

/** Where someone would leave something written. Texts are in nothing else, in any large place. */
export const HOLDS_TEXTS: ReadonlySet<string | undefined> = new Set<LargeFurniture>([
  'cabinet',
  'counter',
  'desk',
  'fallen-bed',
  'files',
  'hospital-bed',
  'shelf',
  'table',
]);

export const at = (level: number, x: number, y: number): GridSpot => ({ level, x, y });
export const link = (spot: GridSpot, side: Direction, kind: PlanLink['kind'], look: string): PlanLink => ({ ...spot, side, kind, look });
export const things = (level: number, list: readonly (readonly [kind: LargeFurniture, ...spots: (readonly [x: number, y: number])[]])[]): PlanFurniture[] =>
  list.flatMap(([kind, ...spots]) => spots.map(([x, y]) => ({ kind, ...at(level, x, y) })));
