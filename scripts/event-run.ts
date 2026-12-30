import {
  conversationView,
  encounterChoices,
  playReplay,
  type Action,
  type Build,
  type GameOptions,
  type GameState,
  type PlayedStep,
  type Replay,
} from '../src/sim/index.ts';
import { Run } from '../src/ui/run.ts';
import { writeAction } from './event-actions.ts';
import { describe, toText } from './replay-report.ts';
import { tellStory } from './story.ts';

/** An event played from its start, in one seed. */
export interface EventRun {
  start: GameState;
  /** After the last action. */
  state: GameState;
  steps: readonly PlayedStep[];
  replay: Replay;
}

/** Not every island has room for every event. Throws the reason if this one does not. */
export const setUp = (build: Build, seed: number, options: GameOptions): Run => new Run(build, seed, options);

/** Throws if an action is not possible at its turn. */
export function playEvent(run: Run, actions: readonly Action[]): EventRun {
  const start = run.state;
  const steps: PlayedStep[] = [];
  for (const [i, action] of actions.entries()) {
    const before = run.state;
    const result = run.act(action);
    if (!result.ok) throw new Error(`Action ${i + 1}, ${writeAction(action)}, was rejected: ${result.reason}. ${possible(before)}`);
    steps.push({ action, before, after: result.state, events: result.events });
  }
  return { start, state: run.state, steps, replay: run.replay };
}

/** Throws if one of these types of events never happened. */
export function expectEvents({ steps }: EventRun, expected: readonly string[]): void {
  const happened = new Set<string>(steps.flatMap(({ events }) => events.map(({ type }) => type)));
  const missing = expected.filter((type) => !happened.has(type));
  if (missing.length > 0) throw new Error(`Never happened: ${missing.join(', ')}. What did: ${[...happened].join(', ') || 'nothing'}`);
}

export function tellEvent(run: EventRun): string {
  const { replay, steps, state } = run;
  const summary = describe(replay, replay.actions.length, playReplay(replay), []);
  const types = steps.map(({ action, events }, i) => `${i + 1} ${writeAction(action)}: ${events.map(({ type }) => type).join(', ') || 'no events'}`);
  const story = steps.length > 0 ? tellStory(replay, steps, 0) : [];
  return [toText(summary), ...story, ...types, possible(state)].join('\n');
}

function possible(state: GameState): string {
  const lines = conversationView(state)?.lines.map(({ id }) => `say:${id}`) ?? [];
  const choices = [...encounterChoices(state).map(writeAction), ...lines];
  return choices.length > 0 ? `Possible now: ${choices.join(' ')}` : 'Nobody is facing the player.';
}
