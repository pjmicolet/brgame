import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { readActions, writeAction } from '../../scripts/event-actions.ts';
import { expectEvents, playEvent, setUp, tellEvent } from '../../scripts/event-run.ts';
import { createGame, type SmallScene } from '../../src/sim/index.ts';
import { PLUGGED } from '../../src/sim/scenarios/plugged.ts';
import { readSmallScene } from '../../src/sim/small-scene-check.ts';
import { actions } from './events/killer-ambush.ts';
import field from './scenes/field.json' with { type: 'json' };

const BUILD = { commit: 'unknown', isDirty: true };
const ambush = (actions: string) => playEvent(setUp(BUILD, 1, { scenario: 'ambushed', contestants: 12 }), readActions(actions));

describe('actions in words', () => {
  it('reads details, numbers, bare hands and repeats', () => {
    expect(readActions('move:north sleep:2 use-weapon:null rest*2')).toEqual([
      { type: 'move', direction: 'north' },
      { type: 'sleep', hours: 2 },
      { type: 'use-weapon', weapon: null },
      { type: 'rest' },
      { type: 'rest' },
    ]);
  });

  it('reads JSON for anything longer', () => {
    expect(readActions('{"type":"attack","target":3}')).toEqual([{ type: 'attack', target: 3 }]);
  });

  it('reads whose collar is opened, and with what code', () => {
    const [action, again] = readActions('open-collar:0=0123*2');
    expect([action, again]).toEqual(Array.from({ length: 2 }, () => ({ type: 'open-collar', wearer: 0, code: '0123' })));
  });

  it('reads who comes along in the boat', () => {
    expect(readActions('leave-by-boat leave-by-boat:1,2')).toEqual([{ type: 'leave-by-boat', with: [] }, { type: 'leave-by-boat', with: [1, 2] }]);
  });

  it('refuses what is not an action', () => {
    expect(() => readActions('dance')).toThrow('No action "dance"');
    expect(() => readActions('rest:2')).toThrow('takes nothing');
  });

  it.each(['move:north', 'rest', 'use-weapon:null', 'sleep:2', 'open-collar:0=0123', 'leave-by-boat', 'leave-by-boat:1,2'])('writes %s as it was read', (text) => {
    expect(readActions(text).map(writeAction)).toEqual([text]);
  });
});

describe('an event', () => {
  it('starts at the scenario and tells what followed', () => {
    const run = ambush('attack');
    expect(run.start).toEqual(createGame(1, { scenario: 'ambushed', contestants: 12 }));
    expect(tellEvent(run)).toContain('1 attack: struck');
  });

  it('searches what the player faces, and tells what they read there', () => {
    const run = playEvent(setUp(BUILD, 1, { scenario: 'code-mine', contestants: 12 }), readActions('inspect'));
    expect(() => expectEvents(run, ['inspected'])).not.toThrow();
    expect(tellEvent(run)).toMatch(/Read in the mine, .*\nCode: number \d is \d \(mine\)\. Missing: hospital, power-station, lighthouse\./);
  });

  it('fails if what was expected never happened', () => {
    const run = ambush('attack');
    expect(() => expectEvents(run, ['struck'])).not.toThrow();
    expect(() => expectEvents(run, ['struck', 'slept'])).toThrow('Never happened: slept');
  });

  it('says why an action was not possible', () => {
    expect(() => ambush('enter')).toThrow('in-encounter');
  });

  it('comes from a file without changing the game', () => {
    const file = 'tests/scripts/events/killer-ambush.ts';
    const told = execFileSync('node', ['scripts/event.ts', file, '--expect', 'struck'], { encoding: 'utf8' });
    expect(told).toContain(`1 ${actions}: struck`);
    expect(told).toContain('Seed 1: ok');
    expect(PLUGGED).toEqual({});
  });
});

describe('a scene', () => {
  const FIELD = 'tests/scripts/scenes/field.json';
  const run = (...args: string[]) => execFileSync('node', ['scripts/event.ts', ...args], { encoding: 'utf8', stdio: 'pipe' });

  it('comes from a file, and tells what happened and who everyone is', () => {
    const told = run(FIELD, '--hours', '12', '--person', 'all');
    expect(told).toMatch(/The player waited until day 1 20:\d\d/);
    for (const name of ['Mara', 'Viktor', 'Edith']) expect(told).toMatch(new RegExp(`^${name} .*#`, 'm'));
  });

  it('works with two people and one pistol', () => {
    expect(run('tests/scripts/scenes/one-pistol.json', '--seeds', '2')).toContain('2 ok, 0 failed, 0 skipped');
  });

  it('has its own people', () => {
    expect(() => run(FIELD, '--contestants', '5')).toThrow('not for a scene');
  });
});

describe('waiting', () => {
  const wait = (scene: SmallScene, hours: number, seed = 1) => playEvent(setUp(BUILD, seed, { scene }), [], hours);

  it('rests on the spot for that long, and is recorded', () => {
    const { start, state, steps, replay } = wait({ people: [] }, 3);
    expect(state.time - start.time).toBe(3 * 3600);
    expect(state.contestants[0]?.position).toEqual(start.contestants[0]?.position);
    expect(replay.actions).toHaveLength(steps.length);
  });

  it('gets out of encounters without attacking anyone', () => {
    const scene: SmallScene = { player: { at: [5, 5] }, people: [{ name: 'Mara', at: [6, 5] }, { name: 'Viktor', base: 'hothead', at: [4, 5], items: ['knife'] }] };
    const runs = Array.from({ length: 10 }, (_, i) => wait(scene, 12, i + 1));
    expect(runs.some(({ start }) => start.encounter !== null)).toBe(true);
    const types = new Set(runs.flatMap(({ steps }) => steps.map(({ action }) => action.type)));
    expect(types).not.toContain('attack');
    for (const { state, start } of runs) expect(state.outcome !== null || state.time >= start.time + 12 * 3600).toBe(true);
  });

  it('closes no areas in three days if the scene names none', () => {
    const { state, waited } = wait({ people: [] }, 72);
    expect(waited).not.toContain('STOPPED EARLY');
    expect(state.zones).toEqual({ active: [], announced: [] });
  });

  /** In how many of five seeds someone in the field plans to kill a companion because few are left. */
  const seedsWithFewLeft = (scene: Partial<SmallScene>) =>
    [1, 2, 3, 4, 5].filter((seed) =>
      wait({ ...readSmallScene(field), ...scene }, 12, seed).state.history.some(({ reasons }) =>
        reasons.some((reason) => reason.type === 'situation' && reason.situation === 'few-left'))).length;

  it('has companions plan to kill each other because few are left at the end of a run, and not at the start', () => {
    expect(seedsWithFewLeft({ stage: 'start' })).toBe(0);
    // On day 1, since on the last day hardly anyone in the field joins anyone.
    expect(seedsWithFewLeft({ stage: 'end', day: 1 })).toBeGreaterThan(0);
  });

  it('says so if the run is over before', () => {
    const { state, waited } = wait({ day: 7, hour: 5, people: [] }, 12);
    expect(state.outcome).not.toBeNull();
    expect(waited).toContain('STOPPED EARLY');
  });
});
