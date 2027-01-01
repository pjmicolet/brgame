import { at, link, things } from './plan-parts.ts';
import type { BuildingPlan, MineRoomKind } from './types.ts';

/** The mine: one long tunnel that bends through the rock, with a chamber at each bend. */
export const MINE = {
  legend: {
    M: 'mine-entrance',
    G: 'gallery',
    C: 'changing-room',
    L: 'lift-cage',
    X: 'explosives-store',
    W: 'old-workings',
  } as const satisfies Record<string, MineRoomKind>,
  levels: [
    [
      'MM.CCCC.......',
      'MM.CCCC..LL...',
      'MMGGGGG..LL...',
      '......G..GG...',
      '.XXX..GGGG....',
      '.XXXGGG..G....',
      '.XXX.....G.WWW',
      '.........GGWWW',
      '...........WWW',
    ],
  ],
  links: [
    link(at(0, 0, 0), 'north', 'outside', 'entrance'),
    link(at(0, 1, 2), 'east', 'opening', 'arch'),
    link(at(0, 4, 2), 'north', 'door', 'wood'),
    link(at(0, 9, 3), 'north', 'door', 'metal'),
    link(at(0, 4, 5), 'west', 'door', 'steel'),
    link(at(0, 10, 7), 'east', 'opening', 'cellar'),
  ],
  furniture: things(0, [
    ['barricade', [1, 0]],
    ['counter', [0, 2], [6, 0], [3, 4]],
    ['sacks', [10, 2]],
    ['cabinet', [3, 0], [4, 0]],
    ['chairs', [6, 1]],
    ['desk', [10, 3]],
    ['crate', [1, 4], [1, 6], [11, 8]],
    ['shelf', [2, 4], [13, 8]],
    ['files', [3, 6]],
    ['fallen-bed', [13, 6]],
    ['table', [10, 1], [12, 6]],
  ]),
  start: { ...at(0, 0, 0), facing: 'south' },
} satisfies BuildingPlan;
