import type { ContestantEvent, Position, Ticks, VisibleSite } from '../sim/index.ts';
import { noteAt, putNote, removeNote, type MapNotes, type SeenNote } from './notes.ts';

/** Where the player was when something happened, and the places they know of afterwards. */
export interface Moment {
  place: Position;
  time: Ticks;
  /** From the sim's `visibleSites`, which leaves out what is inside. */
  sites: readonly VisibleSite[];
}

/**
 * Add what the player just saw to their map. This is the only way automatic notes change. It is
 * given the player's own events and never the game state, so a note cannot show anything that
 * happened out of their sight.
 */
export function remember(
  notes: MapNotes,
  events: readonly ContestantEvent[],
  moment: Moment,
): MapNotes {
  let result = notes;
  for (const event of events) {
    if (event.type !== 'searched' && event.type !== 'scanned') continue;
    for (const site of moment.sites) {
      if (event.discovered.includes(site.id)) result = noteDiscovery(result, site, moment.time);
    }
    if (event.type === 'searched') result = noteSearch(result, event, moment);
  }
  return result;
}

function noteDiscovery(notes: MapNotes, { kind, position }: VisibleSite, time: Ticks): MapNotes {
  const taken = noteAt(notes, position, 'automatic')?.taken ?? [];
  return putNote(notes, {
    source: 'automatic',
    place: position,
    kind,
    taken,
    lastSearch: 'never',
    seenAt: time,
  });
}

function noteSearch(
  notes: MapNotes,
  { found, pickedClean }: Extract<ContestantEvent, { type: 'searched' }>,
  { place, time, sites }: Moment,
): MapNotes {
  const site = sites.find(({ position }) => position.x === place.x && position.y === place.y);
  const before = noteAt(notes, place, 'automatic');
  // Ordinary ground is only worth a note while it is known to have nothing left.
  if (!site && !pickedClean) return removeNote(notes, place, 'automatic');
  const lastSearch: SeenNote['lastSearch'] = found
    ? 'found'
    : pickedClean
      ? 'picked-clean'
      : 'nothing';
  return putNote(notes, {
    source: 'automatic',
    place,
    kind: site?.kind ?? 'ground',
    taken: [...(before?.taken ?? []), ...(found ? [found.type] : [])],
    lastSearch,
    seenAt: time,
  });
}
