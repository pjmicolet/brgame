import type { Direction, Ticks } from '../sim/index.ts';
import type { KeptProblem } from './problems.ts';
import { NOTE_ICONS, type MapNotes, type PlayerNote } from './notes.ts';
import { isStartTime } from './replayFile.ts';

/**
 * What the UI keeps in `Replay.ui`. Nothing here changes how a run plays out. It explains what the
 * player had on screen, and tells recordings apart.
 */
export interface RunUi {
  version: 1;
  id: string;
  /** Real time, in milliseconds. */
  startedAt: number;
  savedAt: number;
  /** Game time when it was last saved. */
  time: Ticks;
  /** Whether the player may still want to go on with it. */
  isOpen: boolean;
  /** Whether the page going away is recorded too. Older recordings do not have this. */
  isWatched?: boolean;
  /** The notes the player wrote, each time they changed them. */
  notes: readonly { at: number; notes: readonly PlayerNote[] }[];
  /** What was on screen at each flag, in the same order as the flags. */
  flags: readonly FlagView[];
}

/** What the player saw when they put a flag, or when the game put one because of a problem. */
export interface FlagView {
  name: string;
  /** The open menu, or 'map' or 'inside' if there was none. */
  screen: string;
  /** The rest of the menu, such as the cursor on the map. */
  menu: Readonly<Record<string, unknown>> | null;
  facing: Direction;
  pointedAt: string | null;
  message: string;
  /** Whether the screen was still changing after an action. */
  isBusy: boolean;
  problem?: KeptProblem;
}

export const newRunUi = (id: string, now: number): RunUi => ({
  version: 1,
  id,
  startedAt: now,
  savedAt: now,
  time: 0,
  isOpen: true,
  isWatched: true,
  notes: [],
  flags: [],
});

export const playerNotes = (notes: MapNotes): PlayerNote[] =>
  notes.filter((note) => note.source === 'player');

type Fields = Readonly<Record<string, unknown>>;
const isObject = (value: unknown): value is Fields => typeof value === 'object' && value !== null;

export const isRunId = (value: unknown): value is string =>
  typeof value === 'string' && /^[0-9a-f-]{8,40}$/.test(value);

/** Null for a recording that this version of the UI cannot make sense of. */
export function readRunUi(ui: unknown): RunUi | null {
  if (!isObject(ui) || ui.version !== 1 || !isRunId(ui.id) || !isStartTime(ui.startedAt)) return null;
  const { savedAt, time, isOpen, notes, flags } = ui;
  if (typeof savedAt !== 'number' || typeof time !== 'number' || typeof isOpen !== 'boolean') return null;
  if (!Array.isArray(notes) || !Array.isArray(flags)) return null;
  const isSound = notes.every(
    (entry: unknown) =>
      isObject(entry) && typeof entry.at === 'number' && Array.isArray(entry.notes) && entry.notes.every(isNote),
  );
  return isSound ? (ui as unknown as RunUi) : null;
}

function isNote(note: unknown): note is PlayerNote {
  if (!isObject(note) || note.source !== 'player' || !isObject(note.place)) return false;
  const { x, y } = note.place;
  const isPlace = Number.isInteger(x) && Number.isInteger(y);
  const isIcon = NOTE_ICONS.some((icon) => icon === note.icon);
  return isPlace && isIcon && typeof note.text === 'string' && typeof note.seenAt === 'number';
}
