import type { Position, Ticks } from '../sim/index.ts';

/**
 * What the player has written down about places. These are not game rules: nothing in the sim
 * reads them. The list is plain JSON data and never changed in place, so it can be saved as it is.
 */
export type MapNotes = readonly MapNote[];

export type NoteIcon = 'food' | 'weapon' | 'danger' | 'person' | 'shelter' | 'question';

export interface MapNote {
  /** The player writes some notes. Others will be kept automatically as things are seen. */
  source: 'player' | 'automatic';
  place: Position;
  icon: NoteIcon;
  /** What was seen there. May be empty for the player's own notes. */
  text: string;
  /** When this was last known to be true. */
  seenAt: Ticks;
}

export const NOTE_ICONS: readonly NoteIcon[] = [
  'food',
  'weapon',
  'danger',
  'person',
  'shelter',
  'question',
];

export const NO_NOTES: MapNotes = [];

const isAt = (note: MapNote, place: Position, source: MapNote['source']): boolean =>
  note.source === source && note.place.x === place.x && note.place.y === place.y;

export function noteAt(
  notes: MapNotes,
  place: Position,
  source: MapNote['source'] = 'player',
): MapNote | null {
  return notes.find((note) => isAt(note, place, source)) ?? null;
}

/** Write a note, replacing any from the same source at the same place. */
export function putNote(notes: MapNotes, note: MapNote): MapNotes {
  return [...removeNote(notes, note.place, note.source), note];
}

export function removeNote(
  notes: MapNotes,
  place: Position,
  source: MapNote['source'] = 'player',
): MapNotes {
  return notes.filter((note) => !isAt(note, place, source));
}
