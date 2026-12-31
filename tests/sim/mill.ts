import type { LargeKind, LargePlace } from '../../src/sim/index.ts';
import { LARGE_PLACES } from '../../src/sim/large-places.ts';

/** A second large place, made up for tests: a hall, a room beside it, and a locked one with a knife in it. */

export const MILL = 'mill' as LargeKind;
export const MILL_ROOMS = { hall: 0, ward: 1, records: 2 } as const;

const at = (x: number, y: number) => ({ level: 0, x, y });

const PLACE: LargePlace = {
  look: 'hospital',
  terrain: 'any',
  plan: {
    legend: { H: 'entrance-hall', W: 'ward', R: 'records' },
    levels: [['HHHWWW', 'HHHWWW', 'RRR...']],
    links: [
      { ...at(1, 0), side: 'north', kind: 'outside', look: 'entrance' },
      { ...at(2, 0), side: 'east', kind: 'opening', look: 'arch' },
      { ...at(1, 1), side: 'south', kind: 'door', look: 'wood' },
    ],
    furniture: [
      { kind: 'crate', ...at(0, 0) },
      { kind: 'desk', ...at(5, 0) },
      { kind: 'shelf', ...at(5, 1) },
      { kind: 'files', ...at(0, 2) },
    ],
    start: { ...at(1, 0), facing: 'south' },
  },
  backDoorPercent: 0,
  furniture: { crate: 'crate', desk: 'desk', shelf: 'shelf', files: 'drawers' },
  passages: [],
  locks: { rooms: ['records'], openedByLooters: [], darkRooms: [] },
  loot: {
    types: ['knife'],
    states: [{ type: 'full', weight: 1 }],
    stock: { full: { knife: { min: 1, max: 1 } }, 'partly-emptied': {}, stripped: {} },
    searchedPercent: { full: 0, 'partly-emptied': 50, stripped: 100 },
    weights: { knife: { records: 1 } },
  },
  texts: {
    all: [
      { id: 'mill-ledger', voice: 'islander', source: 'a ledger', text: 'Forty sacks out, forty sacks in.', tells: 'nothing-useful', rooms: ['ward'] },
      { id: 'mill-note', voice: 'islander', source: 'a note', text: 'The wheel sticks when it rains.', tells: 'nothing-useful', rooms: ['ward'] },
    ],
    alwaysTells: [],
    alwaysFrom: [],
    total: { min: 1, max: 1 },
    useful: { min: 0, max: 0 },
    fewestRooms: 1,
  },
};

/** For the whole test file: every island made from now on has a mill as well. */
export const addMill = (): void => void Object.assign(LARGE_PLACES, { [MILL]: PLACE });
