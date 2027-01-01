import { at, link, things } from './plan-parts.ts';
import type { BuildingPlan, PowerStationRoomKind } from './types.ts';

/** The power station: a large hall in the middle that all other rooms open onto. */
export const POWER_STATION = {
  legend: {
    G: 'gatehouse',
    T: 'turbine-hall',
    B: 'boiler-room',
    C: 'control-room',
    V: 'testing-room',
    S: 'tool-store',
  } as const satisfies Record<string, PowerStationRoomKind>,
  levels: [
    [
      'CCCC.VVVV...',
      'CCCC.VVVV...',
      'CCCC.VVVV...',
      'BBBTTTTTTSSS',
      'BBBTTTTTTSSS',
      'BBBTTTTTTSSS',
      'BBBTTTTTT...',
      '....GG......',
      '....GG......',
    ],
  ],
  links: [
    link(at(0, 5, 8), 'south', 'outside', 'entrance'),
    link(at(0, 0, 6), 'west', 'outside', 'back-door'),
    link(at(0, 4, 7), 'north', 'opening', 'arch'),
    link(at(0, 3, 5), 'west', 'door', 'metal'),
    link(at(0, 3, 3), 'north', 'door', 'glass'),
    link(at(0, 6, 3), 'north', 'door', 'wood'),
    link(at(0, 8, 4), 'east', 'door', 'steel'),
  ],
  furniture: things(0, [
    ['counter', [4, 8], [3, 6]],
    ['boiler', [5, 5], [7, 5], [0, 3], [0, 4]],
    ['crate', [1, 3]],
    ['trolley', [8, 3], [8, 2]],
    ['sacks', [2, 3]],
    ['sink', [2, 6]],
    ['desk', [1, 0], [2, 0], [10, 5]],
    ['files', [0, 1], [9, 5]],
    ['cabinet', [3, 0], [5, 0], [11, 5]],
    ['chairs', [0, 2]],
    ['table', [8, 6], [6, 0], [7, 0]],
    ['shelf', [0, 5], [8, 1], [10, 3], [11, 3]],
  ]),
  start: { ...at(0, 5, 8), facing: 'north' },
} satisfies BuildingPlan;
