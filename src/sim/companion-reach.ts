import { isAlive } from './condition.ts';
import { CONFIG } from './config.ts';
import { isAsleep } from './factors.ts';
import { areCompanions } from './groups.ts';
import { distance } from './map.ts';
import { isInOtherRoom } from './places.ts';
import type { Contestant, ContestantId, GameState } from './types.ts';

/** Whether a companion is awake and near enough to call over. */
export const canTalkTo = (state: GameState, id: ContestantId): boolean =>
  canAttackCompanion(state, id) && !isAsleep(state.contestants[id] as Contestant);

/** Whether a companion is beside the player, who is free to turn to them. */
export const canAttackCompanion = (state: GameState, id: ContestantId): boolean => state.encounter === null && isBesidePlayer(state, id);

/** Whether a companion is alive and close by, with no walls of a large place in between. */
export function isBesidePlayer(state: GameState, id: ContestantId): boolean {
  const { playerId, contestants } = state;
  const other = contestants[id];
  if (!other || !areCompanions(state, id, playerId)) return false;
  const me = contestants[playerId] as Contestant;
  if (!isAlive(other) || isInOtherRoom(state, me, other)) return false;
  return distance(me.position, other.position) <= CONFIG.npc.nearPlayerSteps;
}
