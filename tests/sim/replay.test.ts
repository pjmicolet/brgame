import { afterEach, describe as suite, expect, it } from 'vitest';
import { compareBuild, describe, findMoment, toText } from '../../scripts/replay-report.ts';
import { playRun } from '../../scripts/player.ts';
import { fingerprint } from '../../src/sim/fingerprint.ts';
import {
  CONFIG,
  createGame,
  parseReplay,
  playReplay,
  recordAction,
  startReplay,
  step,
  type Action,
  type GameState,
  type Replay,
} from '../../src/sim/index.ts';
import { accept, deepFreeze, playerOf, roundTrip } from './helpers.ts';

const BUILD = { commit: 'abc1234', isDirty: false };
const REST: Action = { type: 'rest' };
const SCAN: Action = { type: 'scan' };
/** Unlike the other two, this always leaves its mark on the state. */
const EAT: Action = { type: 'eat' };

/** Play a run to its end with the player making the kind of choices an NPC would. */
function playThrough(seed: number, contestants: number): { replay: Replay; state: GameState } {
  let state = createGame(seed, { contestants });
  let replay = startReplay(BUILD, seed, { contestants }, state);
  for (const { action, after } of playRun(seed, { contestants })) {
    state = after;
    replay = recordAction(replay, action, state);
  }
  return { replay, state };
}

/** A short replay without anyone else around. */
function record(...actions: Action[]): Replay {
  let state = createGame(7, { contestants: 1 });
  let replay = startReplay(BUILD, 7, { contestants: 1 }, state);
  for (const action of actions) {
    state = accept(step(state, action));
    replay = recordAction(replay, action, state);
  }
  return deepFreeze(replay);
}

/** A run in which the player lasts for days and there is a group fight, so that it covers most of what can happen. */
function longRun(): ReturnType<typeof playThrough> {
  // Few seeds give such a run and the search is slow, so it starts at one that did when this was written.
  for (let seed = 19; seed < 60; seed++) {
    const run = playThrough(seed, CONFIG.cast.size);
    const isLong = run.state.time > 5 * 24 * 3600 && run.replay.actions.length > 200;
    if (isLong && run.state.fights.some(({ sides }) => sides)) return run;
  }
  throw new Error('No run is long enough');
}

function parsed(value: unknown): Replay {
  const result = parseReplay(JSON.stringify(value));
  if (!result.ok) throw new Error(result.error);
  return result.replay;
}

suite('fingerprint', () => {
  const state = createGame(5);

  it('survives JSON and a different order of properties', () => {
    const reversed = (value: unknown): unknown => {
      if (typeof value !== 'object' || value === null) return value;
      if (Array.isArray(value)) return value.map(reversed);
      return Object.fromEntries(Object.entries(value).reverse().map(([k, v]) => [k, reversed(v)]));
    };
    const value = fingerprint(state);
    expect(value).toMatch(/^[0-9a-f]{16}$/);
    expect(fingerprint(roundTrip(state))).toBe(value);
    expect(fingerprint(reversed(state))).toBe(value);
    expect(fingerprint({ a: 1, b: undefined })).toBe(fingerprint({ a: 1 }));
    expect(fingerprint([-0])).toBe(fingerprint([0]));
  });

  /** Never change these codes: recorded replays hold others like them. */
  it.each([
    [null, 'fb14f37fb87d0715'],
    ['', '901409a29ffb8667'],
    [[], '703325414d8f9731'],
    [{}, '7890bcb6e610c0dd'],
    [[1, '1', true, null, -0, 0.5], 'b7c164a5675851b5'],
    [{ b: [undefined], a: undefined }, 'cc5c0f009d4fbc61'],
    [{ 10: 'ten', 9: 'nine', name: 'Shūya 😀', nested: { list: [{}, []] } }, '09054a3385745914'],
    [[{ a: 1, b: 2 }, { b: 2, a: 1 }, { c: 3, b: 2 }], '15ca79e967ccf00f'],
  ])('of %j stays %s', (value, code) => {
    expect(fingerprint(value)).toBe(code);
  });

  it('tells apart values that look alike', () => {
    const values = [
      null, 0, 1, '1', true, 'true', '', 'null', [], {}, [[]], [1, 2], [2, 1], [12], ['1', '2'],
      ['1;', '2'], ['1', ';2'], [[1], 2], [1, [2]], { a: 1 }, { a: '1' }, { b: 1 }, { a: null },
      { a: { b: 1 } }, { a: {}, b: 1 }, { ab: 1 },
    ];
    expect(new Set(values.map(fingerprint)).size).toBe(values.length);
    const codes = Array.from({ length: 20_000 }, (_, time) => fingerprint({ time }));
    expect(new Set(codes).size).toBe(codes.length);
  });

  it('notices any small change to a state', () => {
    const [first, ...rest] = state.contestants;
    if (!first) throw new Error('Nobody there');
    const changed = [
      { ...state, time: state.time + 1 },
      { ...state, rng: { ...state.rng, d: state.rng.d + 1 } },
      { ...state, contestants: [{ ...first, fatigue: first.fatigue + 1 }, ...rest] },
      { ...state, contestants: [...rest, first] },
    ];
    expect(new Set([state, ...changed].map(fingerprint)).size).toBe(changed.length + 1);
  });
});

suite('playing a replay', () => {
  it('ends a whole run with the full cast in the same state', { timeout: 90_000 }, () => {
    const { replay, state } = longRun();
    const playback = playReplay(parsed(replay));
    expect(playback.divergence).toBeNull();
    expect(playback.lastGood).toBe(replay.actions.length);
    expect(playback.state).toStrictEqual(state);
  });

  it('can stop at any action', () => {
    const replay = record(REST, SCAN, REST);
    let state = createGame(7, { contestants: 1 });
    for (let at = 0; at <= 3; at++) {
      if (at > 0) state = accept(step(state, replay.actions[at - 1] as Action));
      const playback = playReplay(replay, at);
      expect(playback).toMatchObject({ at, lastGood: at, divergence: null });
      expect(playback.state).toStrictEqual(state);
      expect(playback.events.map(([event]) => event?.type)).toEqual(['rested', 'scanned', 'rested'].slice(0, at));
    }
    for (const at of [-1, 4, 0.5, Number.NaN]) expect(() => playReplay(replay, at)).toThrow(RangeError);
  });

  it('goes on from the state it reached just as the original did', () => {
    const replay = record(REST, SCAN, REST, SCAN);
    let { state } = playReplay(replay, 2);
    for (const action of replay.actions.slice(2)) state = accept(step(state, action));
    expect(fingerprint(state)).toBe(replay.fingerprints.at(-1)?.value);
  });
});

suite('divergence', () => {
  const replay = record(REST, SCAN, REST, REST, SCAN);
  const withAction = (at: number, action: unknown) =>
    parsed({ ...replay, actions: replay.actions.map((a, i) => (i === at - 1 ? action : a)) });
  const original = CONFIG.actions.eatHours;
  const rules = CONFIG.actions as { eatHours: number };
  afterEach(() => {
    rules.eatHours = original;
  });

  it('is found at an action that was changed', () => {
    const playback = playReplay(withAction(3, EAT));
    expect(playback).toMatchObject({ at: 3, lastGood: 2 });
    expect(playback.divergence).toEqual({ lastGood: 2, firstBad: 3, rejected: null });
    // Moments before it are still good.
    expect(playReplay(withAction(3, EAT), 2).divergence).toBeNull();
  });

  it('is found at an action that is not possible, whether or not it ever was', () => {
    // The one-hour search was taken out, but may still be in old files.
    for (const action of [{ type: 'search' }, { type: 'dig' }, { type: 'sleep', hours: 99 }]) {
      const playback = playReplay(withAction(4, action));
      expect(playback).toMatchObject({ at: 3, lastGood: 3 });
      expect(playback.divergence).toEqual({ lastGood: 3, firstBad: 4, rejected: 'invalid-action' });
    }
  });

  it('is found at the first action that a change of rules affects', () => {
    const fed = record(REST, EAT, REST);
    rules.eatHours = original * 2;
    expect(playReplay(fed).divergence).toEqual({ lastGood: 1, firstBad: 2, rejected: null });
  });

  it('is found at the start if the island or cast is different', () => {
    const playback = playReplay(parsed({ ...replay, seed: 8 }));
    expect(playback.divergence).toEqual({ lastGood: null, firstBad: 0, rejected: null });
  });

  it('is narrowed down as far as the fingerprints allow', () => {
    const sparse = (tampered: Replay) =>
      ({ ...tampered, fingerprints: tampered.fingerprints.filter(({ at }) => at % 4 === 0) });
    expect(playReplay(sparse(replay))).toMatchObject({ at: 5, lastGood: 4, divergence: null });
    expect(playReplay(sparse(withAction(2, EAT))).divergence).toEqual(
      { lastGood: 0, firstBad: 4, rejected: null },
    );
  });
});

suite('reading a replay', () => {
  const replay: Replay = {
    ...record(REST, SCAN),
    flags: [{ at: 1, name: 'odd', comment: 'this looks wrong' }],
    ui: { notes: [{ x: 1 }], screen: 'map' },
  };

  it('gives back what was written, with the UI data untouched', () => {
    expect(parsed(replay)).toEqual(replay);
    expect(parsed({ ...replay, ui: undefined }).ui).toBeNull();
  });

  it('keeps the options as they were, with or without a scenario', () => {
    for (const options of [{}, { contestants: 3 }, { scenario: 'night' }, { contestants: 3, scenario: 'night' }]) {
      expect(parsed({ ...replay, options }).options).toStrictEqual(options);
    }
  });

  it('accepts actions it does not know, as they may be newer or older', () => {
    const action = { type: 'negotiate', with: 3, tone: 'calm' };
    expect(parsed({ ...replay, actions: [action, SCAN] }).actions[0]).toEqual(action);
  });

  it.each<[string, unknown, string]>([
    ['another kind of file', { name: 'x' }, 'no format version'],
    ['a list', [], 'no format version'],
    ['nothing', null, 'no format version'],
    ['a newer format', { ...replay, format: 2 }, 'format 2 is not supported'],
    ['a bad seed', { ...replay, seed: -1 }, 'Bad seed: -1'],
    ['a missing seed', { ...replay, seed: undefined }, 'Bad seed: missing'],
    ['too many contestants', { ...replay, options: { contestants: 1e9 } }, 'Bad options.contestants'],
    ['no contestants', { ...replay, options: { contestants: 0 } }, 'Bad options.contestants'],
    ['an unknown option', { ...replay, options: { hard: true } }, 'Unknown option: "hard"'],
    ['an unknown scenario', { ...replay, options: { scenario: 'nowhere' } }, 'Unknown scenario: "nowhere"'],
    ['a scenario that is not a name', { ...replay, options: { scenario: 3 } }, 'Unknown scenario: 3'],
    ['a scenario without the people for it', { ...replay, options: { contestants: 1, scenario: 'meet-wary' } }, 'needs at least 2'],
    ['no actions', { ...replay, actions: undefined }, 'Bad actions: missing'],
    ['an action without a type', { ...replay, actions: [REST, {}] }, 'Bad actions[1]'],
    ['an action with a structure in it', { ...replay, actions: [REST, { type: 'a', b: {} }] }, 'Bad actions[1]'],
    ['no fingerprints', { ...replay, fingerprints: [] }, 'Bad fingerprints'],
    ['shuffled fingerprints', { ...replay, fingerprints: [...replay.fingerprints].reverse() }, 'Bad fingerprints'],
    ['a flag after the end', { ...replay, flags: [{ at: 3, name: '', comment: '' }] }, 'Bad flags[0].at: 3'],
    ['a flag without a name', { ...replay, flags: [{ at: 1, comment: '' }] }, 'Bad flags[0].name'],
    ['a bad build', { ...replay, build: { commit: 'a' } }, 'Bad build.isDirty'],
  ])('refuses %s with a clear message', (_, value, message) => {
    const result = parseReplay(JSON.stringify(value));
    expect(result).toMatchObject({ ok: false, error: expect.stringContaining(message) });
  });

  it('refuses text that is not JSON', () => {
    expect(parseReplay('{"format":')).toMatchObject({ ok: false, error: expect.stringContaining('JSON') });
  });
});

suite('the replay report', () => {
  const replay: Replay = {
    ...record(REST, SCAN, REST),
    flags: [{ at: 2, name: 'odd', comment: 'red \u001b[31m\u009b31m' }],
  };

  it('finds moments by number and by flag', () => {
    const moments = [undefined, '0', '3', 'odd', '4', '-1', '1.5', 'other', ''];
    expect(moments.map((at) => findMoment(replay, at))).toEqual([3, 0, 3, 2, null, null, null, null, null]);
  });

  it('warns when the game is not the one it was recorded with', () => {
    expect(compareBuild(BUILD, BUILD)).toEqual([]);
    expect(compareBuild(BUILD, { ...BUILD, commit: 'def5678' })).toHaveLength(1);
    expect(compareBuild({ ...BUILD, isDirty: true }, { ...BUILD, isDirty: true })).toHaveLength(2);
    expect(compareBuild({ ...BUILD, commit: 'unknown' }, BUILD)).toHaveLength(1);
  });

  it('describes the moment, without letting the file control the terminal', () => {
    const summary = describe(replay, 2, playReplay(replay, 2), []);
    const text = toText(summary);
    expect(text).toContain('Action 2 of 3, day 1 07:00');
    expect(text).toContain(`Player: ${playerOf(createGame(7)).name.given}`);
    expect(text).toContain('2. scan');
    expect(text).toContain('action 2: odd');
    expect(text).not.toContain('DIVERGED');
    expect(text.replaceAll('\n', '')).not.toMatch(/\p{Cc}/u);
    expect(roundTrip(summary).player.health).toBe(100);
  });

  it('says where a replay diverged and that the moment was not reached', () => {
    const tampered = { ...replay, actions: [REST, EAT, REST] };
    const text = toText(describe(tampered, 3, playReplay(tampered, 3), []));
    expect(text).toContain('DIVERGED: action 2 does not match the recording. Last match: action 1.');
    expect(text).toContain('Action 3 was not reached.');
  });
});
