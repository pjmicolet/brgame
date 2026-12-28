import { createCharacter } from '../src/sim/character.ts';
import {
  createGame,
  encounterChoices,
  step,
  type Action,
  type EncounterAction,
  type GameEvent,
  type GameState,
  type Mind,
} from '../src/sim/index.ts';
import { createMind, decide, viewOf } from '../src/sim/npc.ts';
import { createRng, nextInt, type Rng } from '../src/sim/rng.ts';

/**
 * A stand-in for the player, for figures and tests that need one: looks for food, sleeps and keeps
 * out of danger zones as an NPC would, and has a policy for encounters.
 */
export type Policy = (state: GameState, choices: readonly EncounterAction[], rng: Rng) => EncounterAction;

export interface PlayedStep {
  action: Action;
  before: GameState;
  after: GameState;
  events: readonly GameEvent[];
}

/** Anything goes, so that everything gets tried. */
export const randomPolicy: Policy = (_, choices, rng) => choices[nextInt(rng, choices.length)] as EncounterAction;

export interface PlayOptions {
  contestants?: number;
  policy?: Policy;
}

/** Play a run to its end, one action at a time. */
export function* playRun(seed: number, { contestants, policy = randomPolicy }: PlayOptions = {}): Generator<PlayedStep, GameState> {
  const rng = createRng(seed, 99);
  const past = { job: '', home: '', reason: '', belief: '' };
  let mind: Mind = createMind(createCharacter(rng, []), past, 0);
  let before = createGame(seed, contestants === undefined ? {} : { contestants });
  while (before.outcome === null) {
    let action: Action;
    if (before.encounter) {
      action = policy(before, encounterChoices(before), rng);
      // They may end up somewhere else.
      mind = { ...mind, route: '' };
    } else {
      ({ action, mind } = decide(viewOf(before, before.playerId), mind, rng));
    }
    const result = step(before, action);
    if (!result.ok) throw new Error(`Seed ${seed}: ${JSON.stringify(action)} was rejected: ${result.reason}`);
    const { state: after, events } = result;
    const search = events.find((event) => event.type === 'inspected');
    mind = { ...mind, searched: search ? { found: search.found !== null, pickedClean: search.pickedClean } : null };
    yield { action, before, after, events };
    before = after;
  }
  return before;
}
