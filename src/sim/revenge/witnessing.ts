import { isWatching, watchKilling } from '../bystanders.ts';
import { CONFIG } from '../config.ts';
import { npcOf, someone } from '../factors.ts';
import { companionsOf } from '../groups.ts';
import { rethinkGoal, undergo } from '../lives.ts';
import type { ContestantId, DraftState, Killing } from '../types.ts';
import { caredFor } from './asking.ts';
import { considerAvenging } from './taking-up.ts';

/**
 * Someone is about to be killed. Whoever sees it knows who did it from here on: `companions` are those
 * who were with them, and have been told of it already. `fighting` is everyone who took part.
 */
export function witnessKilling(
  draft: DraftState,
  victimId: ContestantId,
  by: ContestantId,
  companions: readonly ContestantId[],
  fighting: readonly ContestantId[] = [by, victimId],
): void {
  if (!CONFIG.revenge.isOn) return companions.forEach((id) => rethinkGoal(draft, id, 'killed-companion', by));
  const victim = someone(draft, victimId);
  const bystanders = draft.contestants
    .filter((one) => one.id !== by && !companions.includes(one.id) && isWatching(draft, one, victim))
    .map(({ id }) => id);
  const seenBy = watchKilling(draft, victimId, by, companions, fighting);
  const knownTo = [by, ...companions, ...bystanders];
  const killing: Killing = {
    victim: victimId,
    by,
    time: draft.time,
    position: victim.position,
    companions: companionsOf(draft, victimId).map(({ id }) => id).filter((id) => id !== by),
    knownTo,
    seenBy,
  };
  draft.killings = [...draft.killings, killing];
  for (const id of companions) considerAvenging(draft, id, victimId, by, null);
  for (const id of bystanders) {
    const me = npcOf(draft, id);
    if (!me) continue;
    undergo(draft, id, 'death', victimId, { how: 'saw' });
    if (!caredFor(draft, me, victimId)) continue;
    undergo(draft, id, 'killed-dear', by, { to: victimId, how: 'saw' });
    considerAvenging(draft, id, victimId, by, null);
  }
}
