import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { readActions, writeAction } from '../../scripts/event-actions.ts';
import { expectEvents, playEvent, setUp, tellEvent } from '../../scripts/event-run.ts';
import { createGame } from '../../src/sim/index.ts';
import { PLUGGED } from '../../src/sim/scenarios/plugged.ts';
import { actions } from './events/killer-ambush.ts';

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
