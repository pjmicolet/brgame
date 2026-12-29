import { CONFIG } from '../config.ts';
import { npcOf, type Npc } from '../factors.ts';
import { answerFlight, flightOf, getAway, startActivity, stopChase, takeMatesAlong } from '../getaway.ts';
import { record } from '../groups.ts';
import { canSee, notices, type Showing } from '../noticing.ts';
import { doorsFrom } from '../places.ts';
import { confront, goOnHunting, wantsWords } from '../revenge.ts';
import type { Contestant, Door, DraftState, EncounterAction, EncounterStart, GameEvent } from '../types.ts';
import { change, encounterIn, playerIn, tell } from './basics.ts';
import { face, greet } from './beginning.ts';
import { considerAttack, end } from './course.ts';

/** What the player can do about someone without a word or a blow: watch, hide, come closer or get away. */

/** The player has watched someone for a while, who may have gone or noticed them by now. */
export function finishWatching(draft: DraftState): GameEvent[] {
  if (!draft.encounter) return [];
  const { other } = draft.encounter;
  if (!canSee(draft, playerIn(draft), draft.contestants[other] as Contestant)) return end(draft, 'lost-sight');
  if (isFoundOut(draft, 'watching')) return comeFaceToFace(draft, 'they-noticed-you');
  change(draft, { isWatched: true });
  return [tell(draft, other, { type: 'watched' })];
}

export function hide(draft: DraftState, action: Extract<EncounterAction, { type: 'hide' }>): GameEvent[] {
  if (isFoundOut(draft, 'hiding')) return comeFaceToFace(draft, 'they-noticed-you');
  startActivity(draft, draft.playerId, action);
  return end(draft, 'hidden');
}

export function slipAway(draft: DraftState, room: Door | undefined): GameEvent[] {
  const { playerId } = draft;
  if (isFoundOut(draft, 'slippingAway')) return comeFaceToFace(draft, 'they-noticed-you');
  getAway(draft, playerId, encounterIn(draft).other, 'slip-away', room);
  takeMatesAlong(draft, playerId);
  return end(draft, 'slipped-away');
}

/** Whether the other person notices the player after all. Rolls the dice. */
function isFoundOut(draft: DraftState, seen: Showing): boolean {
  const player = playerIn(draft);
  // In a large place there is a door to go through, rather than a small room to cross.
  const isByDoor = seen === 'slippingAway' && doorsFrom(draft, player) !== null;
  const openness = isByDoor ? CONFIG.hospital.slipAwayOpenPercent : undefined;
  return notices(draft, npcOf(draft, encounterIn(draft).other) as Npc, player, seen, openness);
}

/** They know of the player from now on, and may not like it. */
export function comeFaceToFace(draft: DraftState, how: EncounterStart): GameEvent[] {
  const { other } = encounterIn(draft);
  face(draft);
  if (wantsWords(draft, other)) {
    confront(draft, other, draft.playerId);
    change(draft, { cameToTalk: true });
  } else {
    const attack = considerAttack(draft, other, false);
    if (attack) return [tell(draft, other, { type: 'encounter', how, asksForFood: false }), ...attack];
  }
  return [tell(draft, other, { type: 'encounter', how, asksForFood: false, ...greet(draft, other) })];
}

export function flee(draft: DraftState, room: Door | undefined): GameEvent[] {
  const { playerId } = draft;
  const { other } = encounterIn(draft);
  goOnHunting(draft, other);
  getAway(draft, playerId, other, 'flee', room);
  takeMatesAlong(draft, playerId);
  answerFlight(draft, playerId, other, false);
  return end(draft, 'left');
}

/** The player does not go after someone who runs, or gives up doing so. */
export function letGo(draft: DraftState): GameEvent[] {
  const { playerId } = draft;
  const { other } = encounterIn(draft);
  const isChasing = flightOf(draft, other)?.pursuer === playerId;
  record(draft, playerId, isChasing ? 'stopped-chasing' : 'let-go', [other]);
  if (isChasing) stopChase(draft, other);
  return end(draft, 'let-go');
}
