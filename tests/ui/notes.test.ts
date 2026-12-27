import { describe, expect, it } from 'vitest';
import { moveCursor } from '../../src/ui/directions.ts';
import { draftFor, editDraft, LONGEST_NOTE, saveDraft } from '../../src/ui/noteEditor.ts';
import {
  NO_NOTES,
  noteAt,
  putNote,
  removeNote,
  type MapNote,
} from '../../src/ui/notes.ts';

const HERE = { x: 40, y: 50 };
const THERE = { x: 41, y: 50 };

const type = (text: string, draft = draftFor(NO_NOTES, HERE)) =>
  [...text].reduce((current, key) => editDraft(current, key), draft);

describe('notes', () => {
  it('writes, finds, replaces and removes a note without changing earlier lists', () => {
    const first = saveDraft(NO_NOTES, type('tins left'), 100);
    expect(NO_NOTES).toEqual([]);
    expect(noteAt(first, HERE, 'player')).toEqual({
      source: 'player',
      place: HERE,
      icon: 'question',
      text: 'tins left',
      seenAt: 100,
    });
    expect(noteAt(first, THERE, 'player')).toBeNull();

    const second = saveDraft(first, type(' gone', draftFor(first, HERE)), 200);
    expect(second).toHaveLength(1);
    expect(noteAt(second, HERE, 'player')).toMatchObject({ text: 'tins left gone', seenAt: 200 });
    expect(noteAt(first, HERE, 'player')?.text).toBe('tins left');

    expect(removeNote(second, THERE, 'player')).toEqual(second);
    expect(removeNote(second, HERE, 'player')).toEqual([]);
  });

  it('keeps automatic notes apart from the player\'s own at the same place', () => {
    const seen: MapNote = {
      source: 'automatic',
      place: HERE,
      kind: 'food',
      inside: 'food-source',
      taken: ['fruit'],
      searched: 'some',
      seenAt: 5,
    };
    const notes = putNote(saveDraft(NO_NOTES, type('mine'), 10), seen);
    expect(noteAt(notes, HERE, 'automatic')).toEqual(seen);
    expect(removeNote(notes, HERE, 'player')).toEqual([seen]);
  });

  it('survives being saved as JSON', () => {
    const notes = saveDraft(NO_NOTES, type('safe?'), 10);
    expect(JSON.parse(JSON.stringify(notes))).toEqual(notes);
  });
});

describe('writing a note', () => {
  it('treats game keys as letters and ignores keys that are not text', () => {
    let draft = type('Me wasd');
    for (const key of ['Shift', 'Tab', 'F5', 'Dead', '\u20ac']) draft = editDraft(draft, key);
    expect(draft.text).toBe('Me wasd');
    expect(editDraft(draft, 'Backspace').text).toBe('Me was');
    expect(type('\u00e9t\u00e9').text).toBe('ete');
  });

  it('steps through the icons in both directions and stops at the longest length', () => {
    const draft = draftFor(NO_NOTES, HERE);
    expect(editDraft(draft, 'ArrowRight').icon).toBe('food');
    expect(editDraft(draft, 'ArrowLeft').icon).toBe('shelter');
    expect(type('x'.repeat(LONGEST_NOTE + 5)).text).toHaveLength(LONGEST_NOTE);
  });
});

describe('the map cursor', () => {
  it('moves by tile or by area and stays on the map', () => {
    expect(moveCursor(HERE, 'east', false)).toEqual({ x: 41, y: 50 });
    expect(moveCursor(HERE, 'north', true)).toEqual({ x: 40, y: 34 });
    expect(moveCursor({ x: 3, y: 0 }, 'west', true)).toEqual({ x: 0, y: 0 });
    expect(moveCursor({ x: 127, y: 127 }, 'south', false)).toEqual({ x: 127, y: 127 });
  });
});
