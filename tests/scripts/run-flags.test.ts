import { describe, expect, it } from 'vitest';
import { findQuiet, findRepeats, findStuck, findSudden, LIMITS, nameFindings } from '../../scripts/run-flags.ts';
import { type Action, type GameEvent, type GameState, type PlayedStep } from '../../src/sim/index.ts';
import { patchContestant, soloGame } from '../sim/helpers.ts';

const START = soloGame(1);
const ME = START.playerId;
const MOVE: Action = { type: 'move', direction: 'north' };
const NOISE = { type: 'said', contestantId: ME, otherId: 5, reply: 'Hello.' } as unknown as GameEvent;

const did = (patch: Partial<PlayedStep> = {}): PlayedStep => ({ action: { type: 'rest' }, before: START, after: START, events: [], ...patch });
const rests = (count: number): PlayedStep[] => Array.from({ length: count }, () => did());
const news = (): PlayedStep => did({ events: [NOISE] });

describe('quiet', () => {
  const { doings } = LIMITS.quiet;

  it('starts at the limit', () => {
    expect(findQuiet(rests(doings - 1))).toEqual([]);
    expect(findQuiet(rests(doings))).toMatchObject([{ from: 1, at: doings }]);
  });

  it('is broken by something happening', () => {
    expect(findQuiet([...rests(doings - 1), news(), ...rests(doings - 1)])).toEqual([]);
    expect(findQuiet([news(), ...rests(doings), news()])).toMatchObject([{ from: 2, at: doings + 1 }]);
  });

  it('counts a whole walk as one', () => {
    const walk = Array.from({ length: 100 }, () => did({ action: MOVE }));
    expect(findQuiet([...walk, ...rests(doings - 2)])).toEqual([]);
    expect(findQuiet([...walk, ...rests(doings - 1)])).toHaveLength(1);
  });
});

describe('repeat', () => {
  const said = (otherId: number, reply: string) => did({ events: [{ ...NOISE, otherId, reply } as GameEvent] });

  it('finds the same answer by the same person', () => {
    expect(findRepeats([said(5, 'No.'), did(), said(5, 'No.')])).toMatchObject([{ from: 1, at: 3 }]);
  });

  it('allows the same answer by others, and other answers', () => {
    expect(findRepeats([said(5, 'No.'), said(6, 'No.'), said(5, 'Yes.')])).toEqual([]);
  });
});

describe('sudden', () => {
  const { healthPercent, actions } = LIMITS.sudden;
  const withHealth = (percent: number): GameState => patchContestant(START, ME, { health: percent, maxHealth: 100 });
  const dead = (cause: string): GameState =>
    patchContestant(START, ME, { health: 0, maxHealth: 100, death: { cause, time: 0, weapon: null } } as never);
  /** Well until so many actions before the death. */
  const dying = (count: number, health: number, cause = 'killed'): PlayedStep[] => [
    did({ before: withHealth(health), after: withHealth(10) }),
    ...Array.from({ length: count - 1 }, (_, i) => did({ before: withHealth(10), after: i === count - 2 ? dead(cause) : withHealth(10) })),
  ];

  it('finds a death within the limit', () => {
    expect(findSudden([did({ before: withHealth(10) }), ...dying(actions, healthPercent)])).toMatchObject([{ from: 2, at: actions + 1 }]);
    expect(findSudden(dying(actions + 1, healthPercent))).toEqual([]);
  });

  it('needs good health', () => {
    expect(findSudden(dying(actions, healthPercent - 1))).toEqual([]);
  });

  it('leaves out the end of the last day and a player who lives', () => {
    expect(findSudden(dying(actions, 100, 'detonation'))).toEqual([]);
    expect(findSudden([did({ before: withHealth(100), after: withHealth(1) })])).toEqual([]);
  });
});

describe('stuck', () => {
  const { moves, places } = LIMITS.stuck;
  const at = (x: number) => patchContestant(START, ME, { position: { x, y: 0 }, location: null });
  /** Round and round among so many places. */
  const rounds = (count: number, among: number) =>
    Array.from({ length: count }, (_, i) => did({ action: MOVE, before: at(i % among), after: at((i + 1) % among) }));

  it('needs enough moves among few enough places', () => {
    expect(findStuck(rounds(moves, places))).toMatchObject([{ from: 1, at: moves }]);
    expect(findStuck(rounds(moves - 1, places))).toEqual([]);
    expect(findStuck(rounds(moves, places + 1))).toEqual([]);
  });

  it('is one finding however long it lasts', () => {
    expect(findStuck(rounds(moves * 3, places))).toMatchObject([{ from: 1, at: moves * 3 }]);
  });

  it('leaves out staying in one place', () => {
    expect(findStuck(rests(moves * 2))).toEqual([]);
  });

  it('leaves out going somewhere and back once', () => {
    const path = Array.from({ length: moves + 1 }, (_, i) => at(Math.min(i, moves - i)));
    const there = path.slice(1).map((after, i) => did({ action: MOVE, before: path[i] as GameState, after }));
    expect(findStuck(there)).toEqual([]);
  });
});

it('names findings by kind, in the order of the run', () => {
  const finding = (kind: 'quiet' | 'stuck', at: number) => ({ kind, at, from: 0, weight: 1, comment: '' });
  const named = nameFindings([finding('quiet', 9), finding('stuck', 5), finding('quiet', 2)]);
  expect(named.map(({ name, at }) => [name, at])).toEqual([['quiet-1', 2], ['stuck-1', 5], ['quiet-2', 9]]);
});
