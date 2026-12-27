import type { Action, Flag } from '../sim/index.ts';
import type { FlagView, RunUi } from './runUi.ts';

/**
 * Things that went wrong while playing, kept with the recording as flags that the game puts itself.
 * `npm run replay` lists those like any other flag, and `Replay.ui` has the details.
 */
export interface Problem {
  /** The first three stop the game. */
  kind: 'error' | 'rejection' | 'graphics' | 'slow' | 'closed';
  message: string;
  stack: string | null;
  /** The action that was being worked out, which is not in the recording if it never finished. */
  during: Attempt | null;
}

export interface Attempt {
  action: Action;
  /** Its place in the recording, counted from 1. */
  number: number;
}

export interface KeptProblem extends Problem {
  /** How often this happened at this point of the run. */
  count: number;
  /** Real time, in milliseconds, of the last time. */
  seenAt: number;
}

/** What a recording has besides the run itself. */
export interface Marks {
  flags: readonly Flag[];
  ui: RunUi;
}

const FAMILIES = { error: 'crash', rejection: 'crash', graphics: 'crash', slow: 'slow', closed: 'closed' } as const;
const familyOf = ({ kind }: Problem) => FAMILIES[kind];
export const isCrash = (problem: Problem): boolean => familyOf(problem) === 'crash';

/** Beyond this many of a family, more would say little and only make the file bigger. */
export const MOST_OF_A_FAMILY = 20;
const LONGEST_MESSAGE = 300;
const LONGEST_STACK = 4000;

/** Any time without a new picture that is longer than this counts as a freeze. */
export const FREEZE_MS = 2000;

export const NO_VIEW: Omit<FlagView, 'name'> = {
  screen: 'unknown',
  menu: null,
  facing: 'south',
  pointedAt: null,
  message: '',
  isBusy: false,
};

/** Turn whatever was thrown into words. */
export function problemFrom(kind: 'error' | 'rejection', thrown: unknown, fallback = ''): Problem {
  const isError = thrown instanceof Error;
  const message = isError ? `${thrown.name}: ${thrown.message}` : fallback || String(thrown);
  return { kind, message, stack: isError ? (thrown.stack ?? null) : null, during: null };
}

/** Lines of a stack that say where, in the ways that browsers write them. */
const placesIn = (stack: string | null): string[] =>
  (stack ?? '').split('\n').filter((line) => /:\d+:\d+\)?$/.test(line.trim()));

/** Whether it came from a browser extension or the dev server's own script, so the game can go on. */
export function isForeign({ stack }: Problem): boolean {
  return /extension:\/\/|\/@vite\/client/.test(placesIn(stack)[0] ?? '');
}

/** Add a problem, or count it if it is the same one again. Null if there are too many already. */
export function addProblem(
  marks: Marks,
  problem: Problem,
  at: number,
  view: Omit<FlagView, 'name'>,
  now: number,
): { marks: Marks; count: number } | null {
  const kept: KeptProblem = {
    ...problem,
    message: problem.message.slice(0, LONGEST_MESSAGE),
    stack: problem.stack?.slice(0, LONGEST_STACK) ?? null,
    count: 1,
    seenAt: now,
  };
  const { flags, ui } = marks;
  const before = ui.flags.findIndex(
    ({ name, problem: other }) =>
      other && isSame(other, kept) && flags.some((flag) => flag.name === name && flag.at === at),
  );
  const earlier = ui.flags[before]?.problem;
  if (earlier) {
    const count = earlier.count + 1;
    return { marks: replaceProblem(marks, before, { ...earlier, count, seenAt: now }), count };
  }
  const family = familyOf(problem);
  const number = ui.flags.filter(({ problem: other }) => other && familyOf(other) === family).length + 1;
  if (number > MOST_OF_A_FAMILY) return null;
  const name = `${family}-${number}`;
  const flag = { at, name, comment: summarise(kept) };
  return {
    marks: { flags: [...flags, flag], ui: { ...ui, flags: [...ui.flags, { ...view, name, problem: kept }] } },
    count: 1,
  };
}

/** Durations and the like differ each time without making it a different problem. */
function isSame(a: Problem, b: Problem): boolean {
  const key = ({ kind, message, stack }: Problem) =>
    [kind, message.replace(/\d+/g, '0'), placesIn(stack)[0]?.trim()].join('\n');
  return key(a) === key(b);
}

function replaceProblem({ flags, ui }: Marks, index: number, problem: KeptProblem): Marks {
  const name = ui.flags[index]?.name;
  return {
    flags: flags.map((flag) => (flag.name === name ? { ...flag, comment: summarise(problem) } : flag)),
    ui: { ...ui, flags: ui.flags.map((view, i) => (i === index ? { ...view, problem } : view)) },
  };
}

/** One line for lists of flags. */
function summarise({ message, stack, during, count }: KeptProblem): string {
  const place = placesIn(stack)[0]?.trim().replace(/^at /, '');
  return [
    message.replace(/\s+/g, ' '),
    place && ` [${place}]`,
    during && ` during action ${during.number}, ${JSON.stringify(during.action)}`,
    count > 1 && ` (${count} times)`,
  ]
    .filter(Boolean)
    .join('');
}

// Leaving the page

const LEFT = 'The page was closed, reloaded or left';
const RELOADED = 'The page was reloaded';

/** `reason` is what the dev server said, if it was the one to reload the page. */
export const closing = (reason: string | null): Problem => ({
  kind: 'closed',
  message: reason === null ? LEFT : `The dev server reloaded the page, because of a change to ${reason}`,
  stack: null,
  during: null,
});

/** How the page came to be opened again. */
export interface Arrival {
  isReload: boolean;
  /** The browser dropped the page to save memory. */
  wasDiscarded: boolean;
  /** The player chose to after a crash, which has been recorded already. */
  isAfterCrash: boolean;
  /** An action that was started and never finished. */
  attempt: Attempt | null;
}

/** Complete a recording with how its page went away, which often only shows once it is back. */
export function settleClosing(marks: Marks, at: number, arrival: Arrival, now: number): Marks {
  const { ui } = marks;
  if (!ui.isWatched || arrival.isAfterCrash) return marks;
  const last = ui.flags.findLastIndex(({ problem }) => problem?.kind === 'closed');
  const closed = ui.flags[last]?.problem;
  if (closed && closed.seenAt >= ui.savedAt) {
    const isPlainReload = arrival.isReload && closed.message === LEFT;
    return isPlainReload ? replaceProblem(marks, last, { ...closed, message: RELOADED }) : marks;
  }
  const message = arrival.wasDiscarded
    ? 'The browser dropped the page to save memory'
    : 'The page went away without closing, as when it freezes or the browser crashes';
  const problem: Problem = { kind: 'closed', message, stack: null, during: arrival.attempt };
  const added = addProblem(marks, problem, at, NO_VIEW, now);
  return added ? { ...added.marks, ui: { ...added.marks.ui, savedAt: now } } : marks;
}
