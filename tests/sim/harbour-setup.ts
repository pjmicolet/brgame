import { roomKindsOf } from '../../src/sim/building.ts';
import { hoursToTicks } from '../../src/sim/clock.ts';
import { HARBOUR } from '../../src/sim/harbour-plan.ts';
import { CONFIG, createGame, type Action, type GameEvent, type GameState, type HarbourRoomKind, type ScenarioId, type Site } from '../../src/sim/index.ts';
import { describePlace, placeOfSite } from '../../src/sim/places.ts';
import { createRng, RNG_STREAM } from '../../src/sim/rng.ts';
import { playerInRoom } from '../../src/sim/walking.ts';
import { aloneOn } from './games.ts';
import { deepFreeze, patchContestant, perform, WELL_FED } from './helpers.ts';

/** What the tests of the harbour and its soldiers share. */

export const RULES = CONFIG.harbour;
export const SEEDS = Array.from({ length: 200 }, (_, seed) => seed);
export const FEW = SEEDS.slice(1, 9);
export const MINUTE = hoursToTicks(1 / 60);
export const DUSK = hoursToTicks(CONFIG.time.duskHour - CONFIG.time.dawnHour);
export const ROOMS: readonly HarbourRoomKind[] = roomKindsOf(HARBOUR);
export const SOLDIERS = RULES.duties.map((_, soldier) => soldier);
export const roomOf = (kind: HarbourRoomKind) => ROOMS.indexOf(kind);
export const harbourOf = ({ sites }: GameState) => sites.find(({ kind }) => kind === 'harbour') as Site;

/** The player alone in this room, rested and fed. */
export function alone(room: HarbourRoomKind, time: number, seed = 1): GameState {
  const game = aloneOn(seed);
  const site = harbourOf(game);
  const location = playerInRoom(game, describePlace(game, placeOfSite(site)), roomOf(room));
  return deepFreeze({ ...patchContestant(game, 0, { nourishedUntil: time + WELL_FED.nourishedUntil, position: site.position, location }), time });
}

export const scenario = (id: ScenarioId, seed: number): GameState => createGame(seed, { scenario: id });
export const withLuck = (state: GameState, luck: number): GameState => ({ ...state, rng: createRng(luck, RNG_STREAM.soldiers) });
export const typesOf = (events: readonly GameEvent[]) => events.map(({ type }) => type);

export function performAll(start: GameState, actions: readonly Action[]): { state: GameState; events: GameEvent[] } {
  let state = start;
  const events: GameEvent[] = [];
  for (const action of actions) {
    if (state.outcome) break;
    const done = perform(state, action);
    state = done.state;
    events.push(...done.events);
  }
  return { state, events };
}
