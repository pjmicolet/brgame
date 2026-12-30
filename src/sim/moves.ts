import { CONFIG } from './config.ts';
import { foodOf, type Npc } from './factors.ts';
import { escapeOdds } from './blows.ts';
import { handOf, hasPleaded } from './sides.ts';
import type { Contestant, ContestantId, EncounterAction, Fight, FightEnd, ItemType, Reason } from './types.ts';
import { bestWeapon, itemInHand, weighSparing, weighStopping } from './violence.ts';

/** What someone can do with a turn in a fight, and how NPCs deal with a single opponent. */

export type Move = Extract<
  EncounterAction,
  { type: 'attack' | 'use-weapon' | 'talk' | 'give-food' | 'flee' | 'accept-truce' | 'protect' | 'hold-back' }
>;

export interface Ending {
  end: FightEnd;
  by: ContestantId;
}

/** A fight after a turn, and how it ended if it did. */
export interface Turn {
  fight: Fight;
  ending: Ending | null;
}

export interface Decision {
  move: Move;
  /** Why, if it is anything but fighting on. */
  reasons: readonly Reason[];
}

/** What an NPC does about the person they are up against. */
export function moveAgainst(me: Npc, other: Contestant, fight: Fight, now: number): Decision {
  const mayAsk = !me.isKiller && !other.isKiller && !hasPleaded(fight, me.id);

  const stopping = weighStopping(me, other, fight, now);
  if (stopping.isYes) {
    const { percent, perConversation, food, giveFoodBelowPercent } = CONFIG.violence.plea;
    const canGive = foodOf(me) > 0 && me.health * 100 < me.maxHealth * giveFoodBelowPercent;
    const hope = percent + perConversation * me.stats.conversation + (canGive ? food : 0);
    const type = !mayAsk || escapeOdds(fight, me, other) >= hope ? 'flee' : canGive ? 'give-food' : 'talk';
    return { move: { type }, reasons: stopping.reasons };
  }
  const sparing = weighSparing(me, other);
  if (mayAsk && sparing.isYes) return { move: { type: 'talk' }, reasons: sparing.reasons };
  return { move: rearm(me, handOf(fight, me.id)) ?? { type: 'attack' }, reasons: [] };
}

/** Someone whose last shot is gone first reaches for something better. Null if there is no need to. */
export function rearm(me: Contestant, inHand: ItemType | null): Move | null {
  const best = bestWeapon(me);
  const isSpent = itemInHand(me.items, inHand)?.shots === 0;
  return isSpent && best !== inHand ? { type: 'use-weapon', weapon: best } : null;
}
