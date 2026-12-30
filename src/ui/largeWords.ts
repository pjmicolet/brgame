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
};

const KINDS = Object.keys(LARGE_WORDS) as LargeKind[];

/** One entry for each large place, to go into a table that also has other places. */
export const perLargeKind = <T>(pick: (kind: LargeKind) => T): Record<LargeKind, T> =>
  Object.fromEntries(KINDS.map((kind) => [kind, pick(kind)])) as Record<LargeKind, T>;

/** Null for everything that is not a large place. */
export const largeWords = (kind: SiteKind | PlaceKind): LargeWords | null =>
  Object.hasOwn(LARGE_WORDS, kind) ? LARGE_WORDS[kind as LargeKind] : null;

/** Whether a scenario starts in or at a large place: those are named after it. */
export const isAtLargePlace = (scenario: string): boolean => KINDS.some((kind) => scenario.startsWith(`${kind}-`));
