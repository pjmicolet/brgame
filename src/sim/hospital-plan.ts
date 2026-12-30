import type { BuildingPlan, Direction, GridSpot, HospitalRoomKind, PlanFurniture, PlanLink, ThingKind } from './types.ts';

/** The hospital, laid out by hand. Plain data. */

/** What each piece of furniture is to someone who searches it, or null if there is nothing to look through. */
export const HOSPITAL_FURNITURE = {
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

export type HospitalFurniture = keyof typeof HOSPITAL_FURNITURE;

const GROUND = [
  'OOOOXXX.RRRR.',
  'OOOOXXX.RRRR.',
  'OOOOXXX.RRRR.',
  'BBBBBBBBBBBBB',
  'SSWWWWWWB...B',
  'SSWWWWWWBPPPB',
  'F.WWWWWWFPPPB',
  'F.WWWWWWFPPP.',
  'FFFFFFFFFFFF.',
  'FFFFFFFFFFFF.',
  '.AAAAHHHH....',
  '.AAAAHHHH....',
  '.AAAAHHHH....',
];

const BASEMENT = [
  '..CCCC.....',
  'TTC..C.....',
  'TT...CCCC..',
  '...CCCMMMMM',
  '......MMMMM',
  '......MMMMM',
];

const at = (level: number, x: number, y: number): GridSpot => ({ level, x, y });
const link = (spot: GridSpot, side: Direction, kind: PlanLink['kind'], look: string): PlanLink => ({ ...spot, side, kind, look });
const things = (level: number, list: readonly (readonly [kind: HospitalFurniture, ...spots: (readonly [x: number, y: number])[]])[]): PlanFurniture[] =>
  list.flatMap(([kind, ...spots]) => spots.map(([x, y]) => ({ kind, ...at(level, x, y) })));

/** With the back door, which only some islands have. */
export const HOSPITAL = {
  legend: {
    H: 'entrance-hall',
    F: 'front-corridor',
    A: 'waiting-room',
    W: 'ward',
    P: 'pharmacy',
    B: 'back-corridor',
    X: 'x-ray-room',
    O: 'operating-theatre',
    R: 'records',
    S: 'stairs',
    T: 'stairs',
    C: 'basement-corridor',
    M: 'mortuary',
  } as const satisfies Record<string, HospitalRoomKind>,
  levels: [GROUND, BASEMENT],
  links: [
    link(at(0, 6, 12), 'south', 'outside', 'entrance'),
    link(at(0, 6, 9), 'south', 'opening', 'arch'),
    link(at(0, 7, 9), 'south', 'opening', 'arch'),
    link(at(0, 2, 9), 'south', 'door', 'glass'),
    link(at(0, 4, 8), 'north', 'door', 'ward'),
    link(at(0, 8, 6), 'east', 'door', 'broken'),
    link(at(0, 8, 6), 'north', 'door', 'wing'),
    link(at(0, 2, 3), 'north', 'door', 'theatre'),
    link(at(0, 5, 3), 'north', 'door', 'metal'),
    link(at(0, 10, 3), 'north', 'door', 'wood'),
    link(at(0, 1, 3), 'south', 'opening', 'stairwell'),
    link(at(0, 12, 6), 'south', 'outside', 'back-door'),
    { ...link(at(0, 1, 5), 'south', 'stairs', 'stairs-down'), to: { ...at(1, 0, 1), facing: 'east' } },
    { ...link(at(1, 0, 1), 'west', 'stairs', 'stairs-up'), to: { ...at(0, 1, 5), facing: 'north' } },
    link(at(1, 1, 1), 'east', 'opening', 'cellar'),
    link(at(1, 8, 2), 'south', 'door', 'steel'),
  ],
  furniture: [
    ...things(0, [
      ['barricade', [5, 12], [7, 12]],
      ['counter', [8, 10]],
      ['wheelchair', [5, 10]],
      ['fallen-bed', [8, 9]],
      ['sofa', [1, 12]],
      ['chairs', [4, 10], [4, 11]],
      ['table', [2, 12]],
      ['hospital-bed', [2, 4], [4, 4], [6, 4], [2, 6], [6, 6]],
      ['curtain', [3, 4], [5, 4]],
      ['sink', [7, 4]],
      ['cabinet', [7, 7], [9, 5], [6, 2], [0, 0]],
      ['shelf', [11, 5], [11, 6], [11, 7], [10, 0], [11, 0]],
      ['counter', [9, 7]],
      ['x-ray-machine', [5, 0]],
      ['desk', [4, 0], [11, 2]],
      ['operating-table', [1, 1]],
      ['drip', [3, 0]],
      ['trolley', [3, 1]],
      ['files', [8, 0], [8, 1]],
      ['crate', [0, 5]],
    ]),
    ...things(1, [
      ['boiler', [3, 3]],
      ['sacks', [0, 2]],
      ['slab', [7, 4], [9, 4]],
      ['trolley', [9, 5]],
      ['desk', [6, 5]],
      ['sink', [10, 5]],
    ]),
  ],
  start: { ...at(0, 6, 12), facing: 'north' },
} satisfies BuildingPlan;
