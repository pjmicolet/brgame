import { at, link, things } from './plan-parts.ts';
import type { BuildingPlan, LighthouseRoomKind } from './types.ts';

/** The lighthouse: small rooms in a ring, which can be walked all the way round, with the lamp in the middle. */
export const LIGHTHOUSE = {
  legend: {
    P: 'porch',
    K: 'keepers-kitchen',
    B: 'keepers-bedroom',
    W: 'watch-room',
    L: 'lamp-room',
    O: 'oil-store',
  } as const satisfies Record<string, LighthouseRoomKind>,
  levels: [
    [
      '.KKKBBB.',
      '.KKKBBB.',
      'PPLLLLWW',
      'PPLLLLWW',
      'PPLLLLWW',
      'PPOOOOWW',
      '..OOOO..',
    ],
  ],
  links: [
    link(at(0, 0, 3), 'west', 'outside', 'entrance'),
    link(at(0, 1, 2), 'north', 'door', 'wood'),
    link(at(0, 3, 1), 'east', 'door', 'wood'),
    link(at(0, 6, 1), 'south', 'door', 'glass'),
    link(at(0, 6, 3), 'west', 'door', 'metal'),
    link(at(0, 5, 5), 'east', 'door', 'wood'),
    link(at(0, 1, 5), 'east', 'opening', 'arch'),
  ],
  furniture: things(0, [
    ['cabinet', [0, 2], [3, 0]],
    ['counter', [0, 5]],
    ['sink', [1, 0]],
    ['table', [2, 0], [5, 4]],
    ['desk', [4, 0], [7, 3]],
    ['hospital-bed', [5, 0]],
    ['files', [6, 0], [7, 2]],
    ['shelf', [7, 4], [5, 2], [4, 6], [5, 6]],
    ['chairs', [7, 5]],
    ['boiler', [3, 3]],
    ['crate', [2, 3], [2, 6], [3, 6]],
  ]),
  start: { ...at(0, 0, 3), facing: 'east' },
} satisfies BuildingPlan;
