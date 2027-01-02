import { CONFIG } from '../config.ts';
import { planThreat, wouldDemand, type ThreatPlan } from '../demanding.ts';
import { isHesitant } from '../demeanour.ts';
import { THREATENING_WORDS } from '../dialogue/demands.ts';
import { isAsleep, npcOf } from '../factors.ts';
import { record } from '../groups.ts';
import type { Factor } from '../judge.ts';
import { undergo } from '../lives.ts';
import { tellWitnesses } from '../melee.ts';
import { wrongBy } from '../memories.ts';
import type { Contestant, ContestantId, DraftState, GameEvent, GameState, ThreatMoment } from '../types.ts';
import { situation } from '../violence.ts';
import { wantsToWarn } from '../warnings.ts';
import { change, encounterIn, npcIn, playerIn, tell } from './basics.ts';

/** Null if they don't threaten the player, such as when they have a warning for them or find them asleep. */
export function planAgainstPlayer(state: GameState, id: ContestantId): ThreatPlan | null {
  const me = npcOf(state, id);
  const player = state.contestants[state.playerId] as Contestant;
  if (!me || isAsleep(player) || wantsToWarn(state, id)) return null;
  return planThreat(state, me, player);
}

/** Towards attacking the player. It takes a grudge, or being ready enough to attack, to skip the threat. */
export const fromHoldingBack = (state: GameState, id: ContestantId): Factor[] =>
  holdsBack(state, id) ? [situation(CONFIG.threats.wouldRatherDemand, 'no-harm-in-it', state.playerId)] : [];

/** Being unable to threaten the player lifts the restraint only for those with a grudge. */
function holdsBack(state: GameState, id: ContestantId): boolean {
  const me = npcOf(state, id);
  const player = state.contestants[state.playerId] as Contestant;
  if (!me || isAsleep(player)) return false;
  return (wrongBy(me.mind, player.id) ? planAgainstPlayer(state, id) : wouldDemand(state, me, player)) !== null;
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
