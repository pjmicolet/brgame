import { CONFIG } from './config.ts';
import { fingerprint } from './fingerprint.ts';
import { createGame, SCENE_STANDS_ALONE, type GameOptions } from './game.ts';
import { isObject, show } from './outside-data.ts';
import { isValidSeed } from './rng.ts';
import { checkScenario, isScenario } from './scenarios.ts';
import { BadScene, readSmallScene } from './small-scene-check.ts';
import { step } from './step.ts';
import type { Action, GameEvent, GameState, RejectionReason } from './types.ts';

/**
 * A recording of everything the player did in a run, from which the run can be played again. See
 * doc/replays.md. Moments are given as the number of actions taken so far: 0 is the start of the
 * run, and 3 is just after the third action.
 */
export interface Replay {
  /** Goes up when this structure changes, not when actions or rules do. */
  format: typeof REPLAY_FORMAT;
  /** The version of the game it was recorded with. */
  build: Build;
  seed: number;
  options: GameOptions;
  /** Accepted actions only, since the others change nothing. */
  actions: readonly Action[];
  /** In order, starting with the start of the run. Normally one for every action. */
  fingerprints: readonly Checkpoint[];
  /** Moments that the user marked. */
  flags: readonly Flag[];
  /** Whatever the UI wants to keep, as plain data. The sim never looks at it. */
  ui: unknown;
}

export interface Build {
  /** The git commit, or 'unknown'. */
  commit: string;
  /** Whether there were uncommitted changes, in which case the commit does not tell everything. */
  isDirty: boolean;
}

export interface Checkpoint {
  at: number;
  /** Of the whole state at that moment. */
  value: string;
}

export interface Flag {
  at: number;
  name: string;
  comment: string;
}

export const REPLAY_FORMAT = 1;

/** Start recording a run that was just created. */
export function startReplay(
  build: Build,
  seed: number,
  options: GameOptions,
  state: GameState,
): Replay {
  const fingerprints = [{ at: 0, value: fingerprint(state) }];
  return { format: REPLAY_FORMAT, build, seed, options, actions: [], fingerprints, flags: [], ui: null };
}

/** Add an action that `step` accepted. `state` is what came out of it. */
export function recordAction(replay: Replay, action: Action, state: GameState): Replay {
  const actions = [...replay.actions, action];
  const at = actions.length;
  const fingerprints = [...replay.fingerprints, { at, value: fingerprint(state) }];
  return { ...replay, actions, fingerprints };
}

/** Where a replay stopped matching what was recorded. */
export interface Divergence {
  /** The last moment that was checked and matched. Null if not even the start did. */
  lastGood: number | null;
  /** The first moment that did not match. The cause lies after `lastGood`, up to and including this. */
  firstBad: number;
  /** Why the action was rejected, or null if it went through but led to a different state. */
  rejected: RejectionReason | null;
}

export interface Playback {
  /** The state at the last moment that was reached. */
  state: GameState;
  /** The moment asked for, unless the replay diverged before it. */
  at: number;
  /** The player's events, by action. The first action's are at index 0. */
  events: readonly (readonly GameEvent[])[];
  /** The last moment that was checked and matched. Null if not even the start did. */
  lastGood: number | null;
  divergence: Divergence | null;
}

/** One action of the player and everything it led to. */
export interface PlayedStep {
  action: Action;
  before: GameState;
  after: GameState;
  events: readonly GameEvent[];
}

/** Play a replay up to a moment, by default its end. Stops where it no longer matches. `onStep` gets every action that was accepted. */
export function playReplay(replay: Replay, until: number = replay.actions.length, onStep?: (played: PlayedStep) => void): Playback {
  if (!Number.isInteger(until) || until < 0 || until > replay.actions.length) {
    throw new RangeError(`No such moment: ${until}`);
  }
  const expected = new Map(replay.fingerprints.map(({ at, value }) => [at, value]));
  const events: (readonly GameEvent[])[] = [];
  let state = createGame(replay.seed, replay.options);
  let lastGood: number | null = null;
  const stop = (at: number, divergence: Divergence | null): Playback =>
    ({ state, at, events, lastGood, divergence });

  for (let at = 0; ; at++) {
    if (at > 0) {
      const action = replay.actions[at - 1] as Action;
      const result = step(state, action);
      if (!result.ok) return stop(at - 1, { lastGood, firstBad: at, rejected: result.reason });
      onStep?.({ action, before: state, after: result.state, events: result.events });
      state = result.state;
      events.push(result.events);
    }
    const value = expected.get(at);
    if (value !== undefined) {
      if (value !== fingerprint(state)) return stop(at, { lastGood, firstBad: at, rejected: null });
      lastGood = at;
    }
    if (at === until) return stop(at, null);
  }
}

export type ParsedReplay = { ok: true; replay: Replay } | { ok: false; error: string };

/**
 * Read a replay from JSON that may come from anywhere. Actions are only checked for their general
 * shape, so that a replay still loads when the game has gained or lost some since. Whether they
 * are possible shows during playback.
 */
export function parseReplay(json: string): ParsedReplay {
  let data: unknown;
  try {
    data = JSON.parse(json);
  } catch {
    return { ok: false, error: 'This is not a replay: it is not valid JSON' };
  }
  try {
    return { ok: true, replay: readReplay(data) };
  } catch (error) {
    if (error instanceof BadReplay || error instanceof BadScene) return { ok: false, error: error.message };
    throw error;
  }
}

class BadReplay extends Error {}

function demand(condition: boolean, problem: string): asserts condition {
  if (!condition) throw new BadReplay(problem);
}

function readReplay(data: unknown): Replay {
  demand(isObject(data) && 'format' in data, 'This is not a replay: it has no format version');
  const { format, seed } = data;
  demand(
    format === REPLAY_FORMAT,
    `Replay format ${show(format)} is not supported, only ${REPLAY_FORMAT}`,
  );
  demand(typeof seed === 'number' && isValidSeed(seed), `Bad seed: ${show(seed)}`);
  const actions = list(data.actions, 'actions').map(readAction);
  const readMoment = (value: unknown, where: string): number => {
    const isMoment = Number.isInteger(value) && (value as number) >= 0;
    demand(isMoment && (value as number) <= actions.length, `Bad ${where}.at: ${show(value)}`);
    return value as number;
  };

  const fingerprints = list(data.fingerprints, 'fingerprints').map((entry, i): Checkpoint => {
    const where = `fingerprints[${i}]`;
    demand(isObject(entry), `Bad ${where}: ${show(entry)}`);
    return { at: readMoment(entry.at, where), value: text(entry.value, `${where}.value`) };
  });
  const isInOrder = fingerprints.every(({ at }, i) => i === 0 || at > (fingerprints[i - 1]?.at ?? 0));
  demand(fingerprints[0]?.at === 0 && isInOrder, 'Bad fingerprints: not in order from the start');

  const flags = list(data.flags, 'flags').map((entry, i): Flag => {
    const where = `flags[${i}]`;
    demand(isObject(entry), `Bad ${where}: ${show(entry)}`);
    return {
      at: readMoment(entry.at, where),
      name: text(entry.name, `${where}.name`),
      comment: text(entry.comment, `${where}.comment`),
    };
  });
  return {
    format: REPLAY_FORMAT,
    build: readBuild(data.build),
    seed,
    options: readOptions(data.options),
    actions,
    fingerprints,
    flags,
    ui: data.ui ?? null,
  };
}

function readBuild(build: unknown): Build {
  demand(isObject(build), `Bad build: ${show(build)}`);
  const { isDirty } = build;
  demand(typeof isDirty === 'boolean', `Bad build.isDirty: ${show(isDirty)}`);
  return { commit: text(build.commit, 'build.commit'), isDirty };
}

function readOptions(options: unknown): GameOptions {
  demand(isObject(options), `Bad options: ${show(options)}`);
  const unknown = Object.keys(options).find((key) => !['contestants', 'scenario', 'scene'].includes(key));
  demand(unknown === undefined, `Unknown option: ${show(unknown)}`);
  const { contestants, scenario, scene } = options;
  if (scene !== undefined) {
    demand(contestants === undefined && scenario === undefined, SCENE_STANDS_ALONE);
    return { scene: readSmallScene(scene) };
  }
  const { maxContestants } = CONFIG.replay;
  const isCount = (value: unknown): value is number | undefined =>
    value === undefined ||
    (typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= maxContestants);
  demand(isCount(contestants), `Bad options.contestants: ${show(contestants)}`);
  demand(scenario === undefined || isScenario(scenario), `Unknown scenario: ${show(scenario)}`);
  const problem = scenario === undefined ? null : checkScenario(scenario, contestants);
  demand(problem === null, problem ?? '');
  return { ...(contestants !== undefined && { contestants }), ...(scenario !== undefined && { scenario }) };
}

/** An action has a type, and otherwise only simple values or lists of them. */
function readAction(action: unknown, i: number): Action {
  const isSimple = (value: unknown) => value === null || typeof value !== 'object';
  demand(
    isObject(action) && typeof action.type === 'string' && Object.values(action).flat().every(isSimple),
    `Bad actions[${i}]: ${show(action)}`,
  );
  return action as unknown as Action;
}

function list(value: unknown, name: string): readonly unknown[] {
  demand(Array.isArray(value), `Bad ${name}: ${show(value)}`);
  return value;
}

function text(value: unknown, name: string): string {
  demand(typeof value === 'string', `Bad ${name}: ${show(value)}`);
  return value;
}
