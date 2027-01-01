import { checkAction, completeAction } from './actions.ts';
import { undecidedSleepers } from './companion-reach.ts';
import { flightOf, isLeavingAlone } from './getaway.ts';
import { distance } from './map.ts';
import { isInOtherRoom } from './places.ts';
import { isAlarm } from './soldiers.ts';
import { copyState } from './step.ts';
import type { Action, Contestant, ContestantId, GameState } from './types.ts';

const WALKING: ReadonlySet<Action['type']> = new Set(['move', 'step', 'enter', 'go', 'leave']);

/**
 * Companions asleep beside the player whom they have not decided to leave, if this action takes the player
 * away from any of them. Empty while the player has to get out of danger.
 */
export function sleepersLeftBehind(state: GameState, action: Action): ContestantId[] {
  const sleepers = undecidedSleepers(state);
  if (sleepers.length === 0 || !WALKING.has(action.type) || isInDanger(state)) return [];
  const before = state.contestants[state.playerId] as Contestant;
  if (checkAction(state, before, action) !== null) return [];
  const after = afterWalking(state, before, action);
  const isLeft = (sleeper: Contestant) =>
    isInOtherRoom(state, after, sleeper) || distance(after.position, sleeper.position) > distance(before.position, sleeper.position);
  return sleepers.some(isLeft) ? sleepers.map(({ id }) => id) : [];
}

const isInDanger = (state: GameState): boolean =>
  state.encounter !== null ||
  state.sightings.length > 0 ||
  flightOf(state, state.playerId) !== undefined ||
  isAlarm(state) ||
  isLeavingAlone(state, state.contestants[state.playerId] as Contestant);

function afterWalking(state: GameState, player: Contestant, action: Action): Contestant {
  const draft = copyState(state);
  completeAction(draft, player, { action, startedAt: state.time, endsAt: state.time });
  return draft.contestants[player.id] as Contestant;
}
