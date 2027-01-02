import {
  conversationView,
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
  type TalkOutcome,
  type Traits,
} from '../../src/sim/index.ts';
import { updateContacts } from '../../src/sim/contacts.ts';
import { newTalk } from '../../src/sim/conversation.ts';
import { createMind } from '../../src/sim/npc.ts';
import { deepFreeze, FOOD, NO_PAST, roundTrip, soloGame, WELL_FED } from './helpers.ts';
import { goalOf } from '../../src/sim/staging/basics.ts';

/** People in a meadow, for tests of what happens between them. */

export const HOUR = 3600;
export const HERE = { x: 40, y: 40 };
export const ORDINARY: Traits = { empathy: 50, aggression: 50, determinism: 50, temptation: 50 };
export type Changes = Partial<Omit<Contestant, 'mind'>> & { traits?: Partial<Traits>; mind?: Partial<Mind> };
export type Npc = Contestant & { mind: Mind };

/** Ordinary in every way, but refuses to kill unless they are given a value. */
export const personality = (mind: Changes['mind'], traits: Changes['traits']) => ({
  base: mind?.value === undefined ? 'pacifist' : 'ordinary',
  traits: { ...ORDINARY, ...traits },
  modifiers: [],
  value: 'family',
  feelings: [],
}) as const;

export function person(id: ContestantId, { traits, mind, ...rest }: Changes = {}): Npc {
  const goal = goalOf('leave', null, 'answers');
  const character = { ...personality(mind, traits), goal };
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
export const GUARDED: Changes = { traits: { empathy: 0, aggression: 70, determinism: 65, temptation: 65 }, items: [FOOD], mind: { goal: goalOf('survive') } };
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

/** Face to face with person 1, who has just agreed to talk. */
export function talking(others: Npc[], player: Partial<Contestant> = {}, setUp: (draft: DraftState) => void = () => {}): GameState {
  const draft = scene(others, player);
  const [first] = others as [Npc];
  if (first.mind.feelings.every(({ toward }) => toward !== 0)) {
    draft.contestants[1] = { ...first, mind: { ...first.mind, feelings: [...first.mind.feelings, { toward: 0, affection: 0, trust: 0, fear: 0 }] } };
  }
  draft.encounter = { other: 1, stage: 'talk', isWatched: false, cameToTalk: false, asked: [], fight: null, talk: newTalk('stranger') };
  setUp(draft);
  return deepFreeze(draft) as GameState;
}
export const linesOf = (state: GameState) => conversationView(state)?.lines.map(({ id }) => id) ?? [];

export interface Said {
  state: GameState;
  events: GameEvent[];
}
/** Say these lines, one after the other. The last events are kept. */
export function say(state: GameState, ...lines: string[]): Said {
  let said: Said = { state, events: [] };
  for (const line of lines) {
    const result = step(said.state, { type: 'say', line });
    if (!result.ok) throw new Error(`${line}: ${result.reason}`);
    said = result;
  }
  return said;
}
export const outcomeOf = ({ events }: Said): TalkOutcome | undefined => {
  const over = events.find((event) => event.type === 'talk-over');
  return over?.outcome;
};
export const replyOf = ({ events }: Said) => events.find((event) => event.type === 'said')?.reply;
