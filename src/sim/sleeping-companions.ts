import { wake } from './actions.ts';
import { hoursToTicks } from './clock.ts';
import { sleepersBeside, undecidedSleepers } from './companion-reach.ts';
import { CONFIG } from './config.ts';
import { npcOf } from './factors.ts';
import { record, updateMind } from './groups.ts';
import { undergo } from './lives.ts';
import { distance } from './map.ts';
import { isInOtherRoom } from './places.ts';
import type { Contestant, ContestantId, DraftState, GameEvent } from './types.ts';

export function wakeCompanions(draft: DraftState): GameEvent[] {
  const sleepers = sleepersBeside(draft);
  // The last of them may have woken up in the meantime.
  if (sleepers.length === 0) return [];
  const staysUpUntil = draft.time + hoursToTicks(CONFIG.npc.staysUpAfterWakingHours);
  for (const sleeper of sleepers) {
    draft.contestants[sleeper.id] = wake(sleeper, draft.time).contestant;
    updateMind(draft, sleeper.id, (mind) => ({ ...mind, staysUpUntil }));
  }
  return [{ type: 'woke-companions', contestantId: draft.playerId, companions: sleepers.map(({ id }) => id) }];
}

export function leaveAsleep(draft: DraftState): GameEvent[] {
  const companions = undecidedSleepers(draft).map(({ id }) => id);
  for (const id of companions) updateMind(draft, id, (mind) => ({ ...mind, isLeftAsleep: true }));
  return [{ type: 'left-asleep', contestantId: draft.playerId, companions }];
}

/** Someone whom the player left asleep is awake. If the player has come back, they never find out. */
export function noticeBeingLeft(draft: DraftState, id: ContestantId): void {
  const me = npcOf(draft, id);
  if (!me?.mind.isLeftAsleep) return;
  updateMind(draft, id, ({ isLeftAsleep: _, ...mind }) => mind);
  const player = draft.contestants[draft.playerId] as Contestant;
  if (!isInOtherRoom(draft, me, player) && distance(me.position, player.position) <= CONFIG.social.sight) return;
  undergo(draft, id, 'left-asleep', player.id);
  record(draft, id, 'woke-alone', [player.id]);
}
