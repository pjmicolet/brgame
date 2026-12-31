import type { LargeKind, LargeRoomKind, LootState, PlaceKind, SiteKind } from '../sim/index.ts';

/** What the screens say of each large place. */

export interface LargeWords {
  /** As a label and a heading. */
  name: string;
  /** Within a sentence. */
  the: string;
  /** Said on coming into a room, where the usual words would not fit this place. */
  arrivals: Readonly<Partial<Record<LargeRoomKind, string>>>;
  /** What the entrance shows of what is left in it. Something seen, so never a label. */
  signs: Readonly<Record<LootState, string>>;
}

export const LARGE_WORDS: Readonly<Record<LargeKind, LargeWords>> = {
  hospital: {
    name: 'Hospital',
    the: 'the hospital',
    arrivals: {
      'entrance-hall': 'The entrance hall of the hospital.',
      'basement-corridor': 'A low corridor under the hospital.',
    },
    signs: {
      full: 'Thick dust lies on everything. The cupboards are all closed.',
      'partly-emptied': 'Some torn wrappers lie on the floor. Someone has been at the shelves.',
      stripped: 'Cupboards hang open and empty. Torn wrappers are everywhere.',
    },
  },
  mine: {
    name: 'Mine',
    the: 'the mine',
    arrivals: { 'mine-entrance': 'The entrance of the mine. Cold air comes up from below.', gallery: 'A long tunnel of the mine, held up by timber.' },
    signs: {
      full: 'Grey dust covers the floor. There is not a footprint in it.',
      'partly-emptied': 'Boot prints cross the dust. A few lids lie beside their crates.',
      stripped: 'Crates lie smashed and empty. The dust is trodden flat.',
    },
  },
  'power-station': {
    name: 'Power station',
    the: 'the power station',
    arrivals: { gatehouse: 'The gatehouse of the power station.' },
    signs: {
      full: 'Everything is in its place, under a film of black dust.',
      'partly-emptied': 'There are gaps on the tool racks. Someone has helped themselves.',
      stripped: 'The racks are bare. Every locker has been forced.',
    },
  },
  lighthouse: {
    name: 'Lighthouse',
    the: 'the lighthouse',
    arrivals: { porch: 'The porch of the lighthouse. You can hear the sea.' },
    signs: {
      full: 'It is all tidy, as if the keeper had only just stepped out.',
      'partly-emptied': 'A chair lies on its side. Some shelves have gaps.',
      stripped: 'Drawers lie on the floor. Nothing has been left on the shelves.',
    },
  },
  harbour: {
    name: 'Harbour',
    the: 'the harbour',
    arrivals: { dunes: 'A hollow in the dunes behind the fence. You can see the soldiers from here, and they never come here.' },
    signs: {
      full: 'Boot prints run along the fence, but none come into the hollow.',
      'partly-emptied': 'Boot prints run along the fence, but none come into the hollow.',
      stripped: 'Boot prints run along the fence, but none come into the hollow.',
    },
  },
};

const KINDS = Object.keys(LARGE_WORDS) as LargeKind[];

/** One entry for each large place, to go into a table that also has other places. */
export const perLargeKind = <T>(pick: (kind: LargeKind) => T): Record<LargeKind, T> =>
  Object.fromEntries(KINDS.map((kind) => [kind, pick(kind)])) as Record<LargeKind, T>;

/** Null for everything that is not a large place. */
export const largeWords = (kind: SiteKind | PlaceKind): LargeWords | null =>
  Object.hasOwn(LARGE_WORDS, kind) ? LARGE_WORDS[kind as LargeKind] : null;

/** Whether a scenario starts in or at a large place: those are named after it. */
export const isAtLargePlace = (scenario: string): boolean => KINDS.some((kind) => scenario === kind || scenario.startsWith(`${kind}-`));
