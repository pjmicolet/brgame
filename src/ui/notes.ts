import type { ItemType, PlaceKind, Position, SiteKind, Ticks } from '../sim/index.ts';

/**
 * What is written on the player's map. These are not game rules: nothing in the sim reads them.
 * The list is plain JSON data and never changed in place, so it can be saved as it is.
 */
export type MapNotes = readonly MapNote[];

export type MapNote = PlayerNote | SeenNote;

export type NoteIcon = 'food' | 'weapon' | 'danger' | 'person' | 'shelter' | 'question';

/** Written by the player. */
export interface PlayerNote {
  source: 'player';
  place: Position;
  icon: NoteIcon;
  /** May be empty. */
  text: string;
  seenAt: Ticks;
}

/**
 * Kept automatically: how a place was when the player last searched or spotted it. It holds only
 * what they saw for themselves, so it can be out of date.
 */
export interface SeenNote {
  source: 'automatic';
  place: Position;
  /** Open ground is noted only while it is picked clean. */
  kind: SiteKind | 'ground';
  /** What sort of place it turned out to be. Null until the player has been in. */
  inside: PlaceKind | null;
  /** Everything the player has taken from here, in order. */
  taken: readonly ItemType[];
  /** How much of it they have been through, which says nothing about what they missed. */
  searched: 'nothing' | 'some' | 'everything' | 'picked-clean';
  seenAt: Ticks;
}

type NoteFrom<Source extends MapNote['source']> = Extract<MapNote, { source: Source }>;

export const NOTE_ICONS: readonly NoteIcon[] = [
  'food',
  'weapon',
  'danger',
  'person',
  'shelter',
  'question',
];

export const NO_NOTES: MapNotes = [];

/** The note at a place from one source. The player's own and an automatic one can share a place. */
export function noteAt<Source extends MapNote['source']>(
  notes: MapNotes,
  place: Position,
  source: Source,
): NoteFrom<Source> | null {
  const isMatch = (note: MapNote): note is NoteFrom<Source> =>
    note.source === source && note.place.x === place.x && note.place.y === place.y;
  return notes.find(isMatch) ?? null;
}

/** Write a note, replacing any from the same source at the same place. */
export function putNote(notes: MapNotes, note: MapNote): MapNotes {
  return [...removeNote(notes, note.place, note.source), note];
}

export function removeNote(
  notes: MapNotes,
  place: Position,
  source: MapNote['source'],
): MapNotes {
  const old = noteAt(notes, place, source);
  return notes.filter((note) => note !== old);
}
