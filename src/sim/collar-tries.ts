import { watchersOf } from './bystanders.ts';
import { collarCode } from './collar-code.ts';
import { canAttackCompanion } from './companion-reach.ts';
import { undergo } from './lives.ts';
import { triesLeft, wearerIn, type OpenCollar } from './open-collar.ts';
import { kill } from './run.ts';
import type { DraftState, GameEvent } from './types.ts';

/** The player is done entering a code. */
export function tryCode(draft: DraftState, { wearer, code }: OpenCollar): GameEvent[] {
  const { playerId: contestantId, seed, time } = draft;
  if (wearer !== contestantId && !canAttackCompanion(draft, wearer)) return [{ type: 'collar-unreached', contestantId, wearer }];
  const one = wearerIn(draft, wearer);
  if (code === collarCode(seed).map(({ digit }) => digit).join('')) {
    draft.contestants[wearer] = { ...one, collar: 'disarmed', collarOpenedAt: time };
    for (const id of watchersOf(draft, wearer, contestantId, [])) undergo(draft, id, 'knows-alive', wearer, { how: 'saw' });
    return [{ type: 'collar-opened', contestantId, wearer }];
  }
  const tried = { ...one, wrongTries: (one.wrongTries ?? 0) + 1 };
  draft.contestants[wearer] = tried;
  if (triesLeft(tried) > 0) return [{ type: 'collar-warned', contestantId, wearer, triesLeft: triesLeft(tried) }];
  if (wearer !== contestantId) draft.seenDead = [...draft.seenDead, wearer];
  return [{ type: 'collar-detonated', contestantId, wearer }, ...kill(draft, wearer, 'tampering')];
}
