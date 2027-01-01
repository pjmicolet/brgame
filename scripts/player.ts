import { createCharacters, type Character } from '../src/sim/character.ts';
import {
  createGame,
  conversationView,
  encounterChoices,
  encounterView,
  fightChoices,
  lockedDoorView,
  searchAroundView,
  step,
  type Action,
  type Contestant,
  type EncounterAction,
  type EncounterView,
  type GameState,
  type Mind,
  type PlayedStep,
  type SayAction,
  type ScenarioId,
  type StepResult,
} from '../src/sim/index.ts';
import { createMind, decide, viewOf } from '../src/sim/npc.ts';
import { isRoomAction, walkFor } from '../src/sim/ways.ts';
import { createRng, nextInt, type Rng } from '../src/sim/rng.ts';

/**
 * A stand-in for the player, for figures and tests that need one: looks for food, sleeps and keeps
 * out of danger zones as an NPC would, and has a policy for encounters.
 */
export type Policy = (state: GameState, choices: readonly EncounterAction[], rng: Rng) => EncounterAction | SayAction;

export type { PlayedStep };

/** Anything goes, so that everything gets tried. */
export const randomPolicy: Policy = (state, choices, rng) => {
  const all = state.encounter?.stage === 'fight' ? fightChoices(state) : choices;
  return all[nextInt(rng, all.length)] as EncounterAction;
};

const pick = (choices: readonly EncounterAction[], ...types: EncounterAction['type'][]): EncounterAction => {
  const wanted = types.map((type) => choices.find((choice) => choice.type === type)).find((choice) => choice);
  return wanted ?? (choices[0] as EncounterAction);
};

/** Seeks people out and says whatever comes to mind. Fights only when attacked. */
export const talkingPolicy: Policy = (state, choices, rng) => {
  const lines = conversationView(state)?.lines ?? [];
  if (lines.length > 0) return { type: 'say', line: (lines[nextInt(rng, lines.length)] as { id: string }).id };
  return pick(choices, 'approach', 'talk', 'accept-truce', 'attack', 'walk-away');
};

/** Looks first, talks to people, never starts a fight, and gets out of one when badly hurt. */
export const carefulPolicy: Policy = (state, choices, rng) => {
  const view = encounterView(state) as EncounterView;
  const { health, maxHealth } = state.contestants[state.playerId] as Contestant;
  const isHurt = health * 2 < maxHealth;
  switch (view.stage) {
    case 'spotted':
      if (view.doing === 'sleeping' || isHurt) return pick(choices, 'slip-away');
      return pick(choices, 'watch', nextInt(rng, 2) === 0 ? 'approach' : 'hide');
    case 'face-off':
      return pick(choices, isHurt ? 'flee' : 'talk');
    case 'talk':
      return pick(choices, 'ask-name', 'ask-seen', 'walk-away');
    case 'bluff':
      return pick(choices, 'back-down');
    case 'threatened':
      return pick(choices, 'hand-over', 'have-nothing');
    case 'fight':
      return pick(choices, 'accept-truce', isHurt ? 'flee' : 'attack');
    case 'spoils':
      return pick(choices, 'take', 'walk-away');
    case 'chase':
      return pick(choices, 'let-go');
  }
};

/**
 * Attacks people fairly often, as someone does who plays for the fights, and gets out when badly
 * hurt. Otherwise talks.
 */
export const aggressivePolicy: Policy = (state, choices, rng) => {
  const { health, maxHealth } = state.contestants[state.playerId] as Contestant;
  const isHurt = health * 5 < maxHealth * 2;
  switch (state.encounter?.stage) {
    case 'spotted':
      if (isHurt) return pick(choices, 'slip-away');
      return pick(choices, nextInt(rng, 100) < ATTACKS_PERCENT ? 'attack' : 'approach');
    case 'face-off':
      if (isHurt) return pick(choices, 'flee');
      return pick(choices, nextInt(rng, 100) < ATTACKS_PERCENT ? 'attack' : 'talk');
    case 'fight':
      return pick(choices, isHurt ? 'flee' : 'attack', 'attack');
    case 'spoils':
      return pick(choices, 'take', 'walk-away');
    case 'chase':
      return pick(choices, 'chase', 'let-go');
    default:
      return talkingPolicy(state, choices, rng);
  }
};
const ATTACKS_PERCENT = 60;

export interface PlayOptions {
  contestants?: number;
  scenario?: ScenarioId;
  policy?: Policy;
}

function act(state: GameState, action: Action, seed: number): Extract<StepResult, { ok: true }> {
  const what = `Seed ${seed}: ${JSON.stringify(action)}`;
  let result: StepResult;
  try {
    result = step(state, action);
  } catch (error) {
    throw new Error(`${what} crashed: ${String(error)}`, { cause: error });
  }
  if (!result.ok) throw new Error(`${what} was rejected: ${result.reason}`);
  return result;
}

/** Play a run to its end, one action at a time. */
export function* playRun(seed: number, { contestants, scenario, policy = randomPolicy }: PlayOptions = {}): Generator<PlayedStep, GameState> {
  const rng = createRng(seed, 99);
  const past = { job: '', home: '', reason: '', belief: '' };
  let mind: Mind = createMind(createCharacters(rng, [{ ties: [] }])[0] as Character, past, 0);
  let before = createGame(seed, { ...(contestants !== undefined && { contestants }), ...(scenario !== undefined && { scenario }) });
  // What is left of the way through a large place that they have decided to walk.
  let walk: Action[] = [];
  while (before.outcome === null) {
    let action: Action;
    const [next, ...rest] = walk;
    walk = [];
    if (before.encounter) {
      action = policy(before, encounterChoices(before), rng);
      // They may end up somewhere else.
      mind = { ...mind, route: '' };
    } else if (next && (next.type !== 'open-door' || lockedDoorView(before))) {
      action = next;
      walk = rest;
    } else {
      ({ action, mind } = decide(viewOf(before, before.playerId), mind, rng));
      if (before.contestants[before.playerId]?.location?.stance && isRoomAction(action)) {
        [action, ...walk] = walkFor(before, action) as [Action, ...Action[]];
      }
      if (action.type === 'inspect' && searchAroundView(before)) action = { type: 'search-around' };
    }
    const { state: after, events } = act(before, action, seed);
    const search = events.findLast((event) => event.type === 'inspected');
    mind = { ...mind, searched: search ? { found: search.found, pickedClean: search.pickedClean } : null };
    yield { action, before, after, events };
    before = after;
  }
  return before;
}
