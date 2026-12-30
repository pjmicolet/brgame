import { CONFIG } from '../config.ts';
import { answerFlight, flightOf, getAway, startActivity, stopChase, takeMatesAlong } from '../getaway.ts';
import { record } from '../groups.ts';
import { canSee, notices, type Showing } from '../noticing.ts';
import { doorsFrom } from '../places.ts';
import { personIn } from '../player-goals.ts';
import { confront, goOnHunting, wantsWords } from '../revenge/words.ts';
import { tileAhead } from '../sneaking.ts';
import type { DraftState, EncounterAction, EncounterStart, GameEvent } from '../types.ts';
import { weighAttacking } from '../violence.ts';
import { change, encounterIn, npcIn, playerIn, tell } from './basics.ts';
import { face, greet } from './beginning.ts';
import { considerAttack, end } from './course.ts';
import { fromHoldingBack, openThreat, planAgainstPlayer } from './threat-opening.ts';

export function finishWatching(draft: DraftState): GameEvent[] {
  if (!draft.encounter) return [];
  const { other } = draft.encounter;
  if (!canSee(draft, playerIn(draft), personIn(draft, other))) return end(draft, 'lost-sight');
  if (isFoundOut(draft, 'watching')) return comeFaceToFace(draft, 'they-noticed-you');
  change(draft, { isWatched: true });
  return [tell(draft, other, { type: 'watched' })];
}

export function hide(draft: DraftState, action: Extract<EncounterAction, { type: 'hide' }>): GameEvent[] {
  if (isFoundOut(draft, 'hiding')) return comeFaceToFace(draft, 'they-noticed-you');
  startActivity(draft, draft.playerId, action);
  return end(draft, 'hidden');
}

export function slipAway(draft: DraftState): GameEvent[] {
  const { playerId } = draft;
  if (isFoundOut(draft, 'slippingAway')) return comeFaceToFace(draft, 'they-noticed-you');
  getAway(draft, playerId, encounterIn(draft).other, 'slip-away');
  takeMatesAlong(draft, playerId);
  return end(draft, 'slipped-away');
}

export function sneakPast(draft: DraftState): GameEvent[] {
  const { playerId } = draft;
  const { other } = encounterIn(draft);
  if (isFoundOut(draft, 'sneakingPast')) return comeFaceToFace(draft, 'they-noticed-you');
  const to = tileAhead(draft);
  if (to) startActivity(draft, playerId, { type: 'sneak-past' }, to);
  else {
    draft.meetings = draft.meetings.map((meeting) =>
      meeting.between.includes(playerId) && meeting.between.includes(other) ? { ...meeting, isPassed: true } : meeting,
    );
  }
  return end(draft, 'sneaked-past');
}

/** Rolls the dice. */
function isFoundOut(draft: DraftState, seen: Showing): boolean {
  const player = playerIn(draft);
  // In a large place there is a door to go through, rather than a small room to cross.
  const isByDoor = (seen === 'slippingAway' || seen === 'sneakingPast') && doorsFrom(draft, player) !== null;
  const openness = isByDoor ? CONFIG.hospital.slipAwayOpenPercent : undefined;
  return notices(draft, npcIn(draft, encounterIn(draft).other), player, seen, openness);
}

export function comeFaceToFace(draft: DraftState, how: EncounterStart): GameEvent[] {
  const { other } = encounterIn(draft);
  face(draft);
  if (wantsWords(draft, other)) {
    confront(draft, other, draft.playerId);
    change(draft, { cameToTalk: true });
  } else {
    const attack = considerAttack(draft, other, false, fromHoldingBack(draft, other));
    const met = tell(draft, other, { type: 'encounter', how, asksForFood: false });
    if (attack) return [met, ...attack];
    const wouldAttack = weighAttacking(draft, npcIn(draft, other), playerIn(draft)).isYes;
    const plan = wouldAttack || how === 'they-noticed-you' ? planAgainstPlayer(draft, other) : null;
    if (plan) return [met, ...openThreat(draft, other, plan)];
  }
  return [tell(draft, other, { type: 'encounter', how, asksForFood: false, ...greet(draft, other) })];
}

export function flee(draft: DraftState): GameEvent[] {
  const { playerId } = draft;
  const { other } = encounterIn(draft);
  goOnHunting(draft, other);
  getAway(draft, playerId, other, 'flee');
  takeMatesAlong(draft, playerId);
  answerFlight(draft, playerId, other, false);
  return end(draft, 'left');
}

export function letGo(draft: DraftState): GameEvent[] {
  const { playerId } = draft;
  const { other } = encounterIn(draft);
  const isChasing = flightOf(draft, other)?.pursuer === playerId;
  record(draft, playerId, isChasing ? 'stopped-chasing' : 'let-go', [other]);
  if (isChasing) stopChase(draft, other);
  return end(draft, 'let-go');
}
