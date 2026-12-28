import {
  createContestant,
  step,
  type Action,
  type Contestant,
  type ContestantId,
  type DraftState,
  type EncounterAction,
  type GameEvent,
  type GameState,
  type Mind,
  type Traits,
} from '../../src/sim/index.ts';
import { updateContacts } from '../../src/sim/contacts.ts';
import { createMind } from '../../src/sim/npc.ts';
import { deepFreeze, FOOD, NO_PAST, roundTrip, soloGame, WELL_FED } from './helpers.ts';

/** People in a meadow, for tests of what happens between them. */

export const HOUR = 3600;
export const HERE = { x: 40, y: 40 };
const ORDINARY: Traits = { loyal: 50, generous: 50, bold: 50, calm: 50, trusting: 50, honest: 50 };
export type Changes = Partial<Omit<Contestant, 'mind'>> & { traits?: Partial<Traits>; mind?: Partial<Mind> };
export type Npc = Contestant & { mind: Mind };

export function person(id: ContestantId, { traits, mind, ...rest }: Changes = {}): Npc {
  const goal = { kind: 'truth', target: null } as const;
  const character = { traits: { ...ORDINARY, ...traits }, value: 'no-killing', goal, feelings: [] } as const;
  const base = { ...createContestant(id, HERE), ...WELL_FED, name: { given: `Given${id}`, family: `Family${id}` } };
  return {
    ...base,
    ...rest,
    mind: { ...createMind(character, NO_PAST, 0), lingerUntil: 0, hasScattered: true, ...mind },
  };
}

const solo = soloGame(1);
/** A meadow, with the player and others all in the same spot unless they say otherwise. */
export function scene(people: Npc[], player: Partial<Contestant> = {}): DraftState {
  return {
    ...solo,
    rng: { ...solo.rng },
    time: 2 * HOUR,
    map: { ...solo.map, rows: solo.map.rows.map((row) => ','.repeat(row.length)) },
    sites: [],
    zones: { active: [], announced: [] },
    contestants: [{ ...createContestant(0, HERE), ...WELL_FED, ...player }, ...people],
    contacts: [],
    fights: [],
    history: [],
    traces: {},
  };
}
const MANY = 300;
/** Will not talk to a stranger. */
export const GUARDED: Changes = { traits: { trusting: 5, honest: 10 }, items: [FOOD], mind: { goal: { kind: 'survive', target: null } } };
export const busy = (action: Action, startedAt = HOUR, endsAt = 9 * HOUR) => ({ activity: { action, startedAt, endsAt } });
export const ASLEEP = busy({ type: 'sleep', hours: 8 });
/** Everyone else stays where they are for a long time. */
export const STILL = busy({ type: 'rest' });
export const typesOf = (events: readonly GameEvent[]) => events.map(({ type }) => type);
export const stageOf = ({ encounter }: GameState) => encounter?.stage ?? null;

/** The first try, over different dice, in which the arrival of `id` goes a certain way. */
export function arrive(start: DraftState, id: ContestantId, test: (state: DraftState, events: GameEvent[]) => boolean) {
  for (let i = 0; i < MANY; i++) {
    const state: DraftState = { ...roundTrip(start), rng: { a: i, b: i * 7919, c: 5, d: 1 } };
    const events = updateContacts(state, id);
    if (test(state, events)) return { state: deepFreeze(state) as GameState, events };
  }
  throw new Error('Never happens');
}
export const noticed = (...ids: ContestantId[]) => (state: DraftState) =>
  state.contacts[0]?.noticedBy.join() === ids.join();

/** The first try in which an action leads to a certain kind of event. */
export function until(start: GameState, action: EncounterAction, test: (state: GameState, events: GameEvent[]) => boolean) {
  for (let i = 0; i < MANY; i++) {
    const result = step({ ...start, rng: { a: i, b: i * 104729, c: 9, d: 1 } }, action);
    if (!result.ok) throw new Error(result.reason);
    if (test(result.state, result.events)) return result;
  }
  throw new Error('Never happens');
}
