import { planThreat, type ThreatPlan } from '../demanding.ts';
import { isHesitant } from '../demeanour.ts';
import { THREATENING_WORDS } from '../dialogue/demands.ts';
import { npcOf } from '../factors.ts';
import { record } from '../groups.ts';
import { undergo } from '../lives.ts';
import { tellWitnesses } from '../melee.ts';
import type { Contestant, ContestantId, DraftState, GameEvent, GameState, ThreatMoment } from '../types.ts';
import { wantsToWarn } from '../warnings.ts';
import { change, encounterIn, npcIn, playerIn, tell } from './basics.ts';

/** Null if they don't threaten the player, such as when they have a warning for them. */
export function planAgainstPlayer(state: GameState, id: ContestantId): ThreatPlan | null {
  const me = npcOf(state, id);
  if (!me || wantsToWarn(state, id)) return null;
  return planThreat(state, me, state.contestants[state.playerId] as Contestant);
}

/** Someone who stands in front of the player threatens them. */
export function openThreat(draft: DraftState, id: ContestantId, { demand, reasons }: ThreatPlan): GameEvent[] {
  const { playerId } = draft;
  record(draft, id, 'threatened', [playerId], reasons);
  undergo(draft, playerId, 'threatened', id);
  tellWitnesses(draft, playerId, id, 'threatened-someone');
  change(draft, { stage: 'threatened', threat: { demand, text: '', looks: 0, hasProved: false } });
  return [speak(draft, id, demand === 'food' ? 'demands-food' : 'demands-weapon')];
}

/** What they say goes by the state their gun is in at that moment. */
export function speak(draft: DraftState, id: ContestantId, moment: ThreatMoment): GameEvent {
  const { threat } = encounterIn(draft);
  const lines = THREATENING_WORDS[moment][isHesitant(draft, npcIn(draft, id), playerIn(draft)) ? 'hesitant' : 'straight'];
  const text = lines[(id + (threat?.looks ?? 0)) % lines.length] as string;
  if (threat) change(draft, { threat: { ...threat, text } });
  return tell(draft, id, { type: 'threatened', moment, text });
}
