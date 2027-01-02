import { required } from '../assert.ts';
import { handOver, moveItem } from '../blows.ts';
import { foodOf, type Npc } from '../factors.ts';
import { areCompanions, record } from '../groups.ts';
import { undergo } from '../lives.ts';
import { weighSharing } from '../social/food.ts';
import type { ContestantId, DraftState, GameEvent } from '../types.ts';
import { itemInHand, weaponSeenOn } from '../violence.ts';
import { npcIn, playerIn, tell, type Told } from './basics.ts';

export function shareFood(draft: DraftState, me: Npc): Told {
  const player = playerIn(draft);
  if (foodOf(me) === 0) return { type: 'no-food-given', why: 'has-none' };
  const verdict = weighSharing(me, player, draft.time, !areCompanions(draft, me.id, player.id));
  if (!verdict.isYes) {
    record(draft, me.id, 'refused-food', [player.id], verdict.reasons);
    return { type: 'no-food-given', why: 'will-not-share' };
  }
  record(draft, me.id, foodOf(me) === 1 ? 'gave-last-food' : 'shared-food', [player.id], verdict.reasons);
  undergo(draft, me.id, 'shared-with', player.id);
  return { type: 'got-food', food: handOver(draft, me.id, player.id) };
}

export function giveFood(draft: DraftState, otherId: ContestantId): GameEvent {
  const kind = foodOf(playerIn(draft)) === 1 ? 'gave-last-food' : 'shared-food';
  const food = handOver(draft, draft.playerId, otherId);
  undergo(draft, otherId, kind, draft.playerId);
  record(draft, draft.playerId, kind, [otherId]);
  return tell(draft, otherId, { type: 'gave-food', food });
}

export function giveWeapon(draft: DraftState, otherId: ContestantId): GameEvent {
  const player = playerIn(draft);
  const weapon = required(itemInHand(player.items, weaponSeenOn(npcIn(draft, otherId), player)), `Player ${player.id} has no weapon to give to ${otherId}`);
  record(draft, player.id, 'gave-weapon', [otherId]);
  return tell(draft, otherId, { type: 'gave-weapon', item: moveItem(draft, player.id, otherId, player.items.indexOf(weapon)) });
}
