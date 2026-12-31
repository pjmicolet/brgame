import { at, link, things } from './plan-parts.ts';
import type { BuildingPlan, HarbourRoomKind } from './types.ts';

/** The harbour: from the dunes through the gate and the yard, or through a hole in the fence and the sheds, to the quay. */
export const HARBOUR = {
  legend: {
    D: 'dunes',
    G: 'harbour-gate',
    Y: 'harbour-yard',
    S: 'harbour-store',
    H: 'boat-shed',
    B: 'barracks',
    Q: 'quay',
  } as const satisfies Record<string, HarbourRoomKind>,
  levels: [
    [
      '..BBBBBQQ',
      'GGBBBBBQQ',
      'GGYYYYYQQ',
      'GGYYYYYQQ',
      'DDYYYYYQQ',
      'DDSSSHHQQ',
      'DDSSSHHQQ',
    ],
  ],
  links: [
    link(at(0, 0, 5), 'west', 'outside', 'entrance'),
    link(at(0, 0, 4), 'north', 'opening', 'arch'),
    link(at(0, 1, 5), 'east', 'opening', 'arch'),
    link(at(0, 1, 2), 'east', 'door', 'metal'),
    link(at(0, 3, 4), 'south', 'door', 'metal'),
    link(at(0, 4, 2), 'north', 'door', 'wood'),
    link(at(0, 6, 3), 'east', 'door', 'metal'),
    link(at(0, 4, 6), 'east', 'door', 'wood'),
    link(at(0, 6, 5), 'east', 'door', 'metal'),
    link(at(0, 6, 1), 'east', 'door', 'wood'),
  ],
  furniture: things(0, [
    ['barricade', [1, 1], [5, 4]],
    ['desk', [0, 1]],
    ['crate', [2, 4], [2, 6], [8, 6]],
    ['shelf', [3, 6], [4, 0], [5, 0]],
    ['sacks', [5, 5]],
    ['hospital-bed', [2, 0], [3, 0]],
    ['cabinet', [6, 0]],
  ]),
  start: { ...at(0, 0, 5), facing: 'east' },
} satisfies BuildingPlan;
