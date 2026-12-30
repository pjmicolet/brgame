import type { Position, Ticks } from '../sim/index.ts';
import { hasGlyph } from './glyphs.ts';
import { NOTE_ICONS, noteAt, putNote, type MapNotes, type NoteIcon } from './notes.ts';

/** A note being written. */
export interface NoteDraft {
  place: Position;
  icon: NoteIcon;
  text: string;
}

export const LONGEST_NOTE = 28;

/** Start from the player's note at a place, or a blank one. */
export function draftFor(notes: MapNotes, place: Position): NoteDraft {
  const existing = noteAt(notes, place, 'player');
  return { place, icon: existing?.icon ?? 'question', text: existing?.text ?? '' };
}

/** Apply one key press, given as `KeyboardEvent.key`. Keys that mean nothing here are ignored. */
export function editDraft(draft: NoteDraft, key: string): NoteDraft {
  switch (key) {
    case 'ArrowLeft':
      return { ...draft, icon: besideIcon(draft.icon, -1) };
    case 'ArrowRight':
      return { ...draft, icon: besideIcon(draft.icon, 1) };
    default:
      return { ...draft, text: typeKey(draft.text, key, LONGEST_NOTE) };
  }
}

/** Add what a key types to a text, or take a character away. */
export function typeKey(text: string, key: string, longest: number): string {
  if (key === 'Backspace') return text.slice(0, -1);
  if ([...key].length !== 1 || text.length >= longest) return text;
  // The font has no accents, so keep the plain letter.
  const letter = key.normalize('NFD').charAt(0);
  return hasGlyph(letter) ? text + letter : text;
}

export function saveDraft(notes: MapNotes, draft: NoteDraft, now: Ticks): MapNotes {
  return putNote(notes, { ...draft, text: draft.text.trim(), source: 'player', seenAt: now });
}

function besideIcon(icon: NoteIcon, change: number): NoteIcon {
  const next = NOTE_ICONS.indexOf(icon) + change;
  return NOTE_ICONS[(next + NOTE_ICONS.length) % NOTE_ICONS.length] as NoteIcon;
}
