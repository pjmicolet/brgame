import type { Contestant, GameState, PlayedStep, Replay } from '../src/sim/index.ts';
import { rememberAction, rememberStart } from '../src/ui/memory.ts';
import { writeEnding } from '../src/ui/story.ts';
import { formatDayAndTime } from '../src/ui/text.ts';
import { isEventful, isWalking } from './happenings.ts';
import { phrase, place } from './replay-report.ts';
import { openingWords, wordsAfter } from './told-words.ts';

/** Tells a stretch of a run in order, for reading. */

interface Entry {
  from: number;
  to: number;
  /** What the actions have in common if they can be told together, or null. */
  routine: 'walk' | 'search' | 'rest' | null;
  did: string;
  words: readonly string[];
  before: GameState;
  after: GameState;
}

const SEARCHING: ReadonlySet<string> = new Set(['enter', 'inspect', 'search-around', 'leave']);

/** `steps` are those of the replay from its start, up to the last action to tell. */
export function tellStory(replay: Replay, steps: readonly PlayedStep[], from: number): string[] {
  const [first] = steps;
  const early = from === 0 ? flagsIn(replay, { from: 0, to: 0 }) : [];
  if (!first) return ['Nothing was played.', ...early];
  const entries: Entry[] = [];
  let memory = rememberStart(first.before);
  const opening = from === 0 ? openingWords(first.before, memory) : [];
  steps.forEach((played, i) => {
    const { action, before, after, events } = played;
    if (i + 1 >= from) entries.push(entryOf(played, i + 1, wordsAfter(played, memory)));
    memory = rememberAction(memory, before, action, { state: after, events });
  });
  const ending = writeEnding((steps.at(-1) as PlayedStep).after);
  return [
    ...opening.map((text) => `START ${text}`),
    ...early,
    ...fold(entries).flatMap((entry) => [write(entry), ...flagsIn(replay, entry)]),
    ...(ending ? [`END ${ending.title}. ${ending.text} You lasted ${ending.survived}.`] : []),
  ];
}

function entryOf(played: PlayedStep, at: number, words: readonly string[]): Entry {
  const { action, before, after } = played;
  return { from: at, to: at, routine: routineOf(played), did: phrase(action), words, before, after };
}

function routineOf(played: PlayedStep): Entry['routine'] {
  if (isEventful(played) || played.events.some(({ type }) => type === 'dawn' || type === 'ended')) return null;
  if (isWalking(played)) return 'walk';
  if (SEARCHING.has(played.action.type)) return 'search';
  return played.action.type === 'rest' ? 'rest' : null;
}

/** Tell routine actions of one kind in a row together. */
function fold(entries: readonly Entry[]): Entry[] {
  const folded: Entry[] = [];
  for (const entry of entries) {
    const last = folded.at(-1);
    if (last && last.routine !== null && last.routine === entry.routine) {
      const words = [...new Set([...last.words, ...entry.words])];
      folded[folded.length - 1] = { ...last, to: entry.to, did: entry.routine as string, words, after: entry.after };
    } else {
      folded.push(entry);
    }
  }
  return folded;
}

const playerIn = (state: GameState): Contestant => state.contestants[state.playerId] as Contestant;

function write({ from, to, routine, did, words, before, after }: Entry): string {
  const actions = from === to ? `${from}` : `${from}-${to}`;
  const count = from === to ? '' : ` x${to - from + 1}`;
  const where = routine === 'walk' ? ` to ${place(playerIn(after).position)}` : '';
  const [was, is] = [playerIn(before).health, playerIn(after).health];
  const health = was === is ? '' : ` [health ${was} to ${is}]`;
  return `${actions}. ${formatDayAndTime(before.time)} ${did}${count}${where}${health}${words.length > 0 ? ` | ${words.join(' ')}` : ''}`;
}

const flagsIn = ({ flags }: Replay, { from, to }: Pick<Entry, 'from' | 'to'>): string[] =>
  flags.filter(({ at }) => at >= from && at <= to).map(({ at, name, comment }) => `  FLAG ${name} at action ${at}: ${comment}`);
