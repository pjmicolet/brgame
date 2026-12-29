import { isAlive } from '../condition.ts';
import { roomAhead } from '../encounter-view.ts';
import { startFight } from '../fight.ts';
import { dropFlight, enterRoom, flightOf, isRunning, matesWith, stopChase } from '../getaway.ts';
import { record } from '../groups.ts';
import { because } from '../judge.ts';
import { canSee } from '../noticing.ts';
import { noteFound } from '../revenge.ts';
import { haveJustFought } from '../sides.ts';
import type { Contestant, ContestantId, DraftState, GameEvent } from '../types.ts';
import { change, IN_FIGHT, playerIn, tell } from './basics.ts';
import { begin, opening } from './beginning.ts';

/** Going after someone inside a large place: the player after them, or they after the player. */

/** The player sees by which door someone gets away, and can go after them. */
export function seeThemRun(draft: DraftState, id: ContestantId): GameEvent[] {
  draft.encounter = { ...IN_FIGHT, other: id, stage: 'chase', fight: null };
  return [tell(draft, id, { type: 'ran-off', room: roomAhead(draft.contestants[id] as Contestant) as number })];
}

/** The player has caught up with someone. The first move is theirs, and a blow comes as a surprise. */
export function runDown(draft: DraftState, id: ContestantId): GameEvent[] {
  const events = begin(draft, id, 'you-caught-up');
  record(draft, draft.playerId, 'attacked', [id]);
  const fight = startFight(draft, draft.playerId, id, true);
  change(draft, { ...IN_FIGHT, stage: 'fight', fight });
  return [...events, ...opening(draft, id, fight)];
}

/**
 * Whoever is still after the player as an encounter with `other` ends, if they are in the room by now
 * or come in at this moment. Null if the player is running again. The chase may be called off here.
 */
export function pursuerBeside(draft: DraftState, other: ContestantId): ContestantId | null {
  const { playerId } = draft;
  const player = playerIn(draft);
  const id = flightOf(draft, playerId)?.pursuer ?? null;
  if (id === null || !isAlive(player) || isRunning(player)) return null;
  const one = draft.contestants[id] as Contestant;
  if (!isAlive(one) || one.activity?.action.type !== 'chase' || id === other || haveJustFought(draft, id, playerId)) {
    // They were part of it themselves, or have something else on their mind.
    if (isAlive(one)) record(draft, id, 'stopped-chasing', [playerId], [because('someone-else-there', other)]);
    stopChase(draft, playerId);
    dropFlight(draft, playerId);
    return null;
  }
  return canSee(draft, player, one) || one.activity.endsAt <= draft.time ? id : null;
}

/**
 * Someone who was after the player has had to wait for this. The player has seen them, so there is no
 * catching them unawares, nor any getting away for nothing. The chase is over, so it happens only once.
 */
export function faceUpTo(draft: DraftState, id: ContestantId): GameEvent[] {
  const { playerId } = draft;
  const room = playerIn(draft).location?.room as number;
  for (const mate of matesWith(draft, id)) enterRoom(draft, mate.id, room);
  enterRoom(draft, id, room);
  dropFlight(draft, playerId);
  record(draft, id, 'caught-up', [playerId]);
  const events = begin(draft, id, 'both-noticed');
  noteFound(draft, id, playerId);
  return events;
}
