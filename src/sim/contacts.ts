import { hasDeparted, isAlive } from './condition.ts';
import { CONFIG } from './config.ts';
import { areCompanions } from './groups.ts';
import { fightBetween, isInteractive, meetPlayer } from './encounters.ts';
import { undergo } from './lives.ts';
import { distance } from './map.ts';
import { isBelievedAlive } from './memories.ts';
import { canSee, isClose, isWalledOff, notices, showing, type Showing } from './noticing.ts';
import { haveJustFought, isFacingPlayer, isInMelee } from './sides.ts';
import { meet } from './social/meeting.ts';
import type {
  Contestant,
  ContestantId,
  DraftState,
  GameEvent,
  GameState,
  Meeting,
  Position,
} from './types.ts';
import { isOnGrid } from './walking.ts';

/** Everyone close by whom this contestant has noticed. */
export function nearbyContestants(state: GameState, id: ContestantId): Contestant[] {
  const me = state.contestants[id];
  if (!me) return [];
  return state.meetings
    .filter(({ between, aware }) => between.includes(id) && aware.includes(id))
    .map(({ between: [a, b] }) => state.contestants[a === id ? b : a] as Contestant)
    .filter((other) => isAlive(other) && canSee(state, me, other))
    .sort((a, b) => a.id - b.id);
}

/**
 * Bring meetings up to date after a contestant left the base, moved, or went in or out of
 * somewhere. When two people come close, each notices the other or not, once until they have been
 * well apart again. Walls put this off until they are in the same room, and see looks.ts for the player
 * in a large place.
 */
export function updateContacts(draft: DraftState, id: ContestantId, isLeavingBase = false): GameEvent[] {
  const me = draft.contestants[id] as Contestant;
  if (!isAlive(me)) return [];
  const { position } = me;
  draft.meetings = draft.meetings.filter(({ between: [a, b], isPassed }) => {
    if (a !== id && b !== id) return true;
    const other = draft.contestants[a === id ? b : a] as Contestant;
    if (isPassed && isWalledOff(draft, me, other)) return false;
    return distance(other.position, position) <= CONFIG.contact.endDistance;
  });

  const events: GameEvent[] = [];
  const met: Meeting[] = [];
  for (const other of draft.contestants) {
    if (other.id === id || !isAlive(other) || !hasDeparted(other, draft.time)) continue;
    // Companions know where they are.
    if (!isClose(me, other) || areCompanions(draft, id, other.id)) continue;
    const between = [Math.min(id, other.id), Math.max(id, other.id)] as const;
    const current = draft.meetings.find((m) => m.between[0] === between[0] && m.between[1] === between[1]);
    const canLook = !isWalledOff(draft, me, other) && !isOnGrid(me) && !isOnGrid(other);
    if (current && (current.hasLooked || !canLook)) continue;

    const aware = canLook ? whoNotices(draft, me, other, isLeavingBase ? 'leavingBase' : 'walking') : [];
    const meeting: Meeting = { between, aware, hasLooked: canLook };
    if (aware.length > 0) met.push(meeting);
    events.push(...noteLook(draft, meeting, position));
  }
  return [...events, ...faceEachOther(draft, met)];
}

/** Which of two people notice the other. `shows` is what the first looks like. */
export function whoNotices(draft: DraftState, me: Contestant, other: Contestant, shows: Showing): ContestantId[] {
  return [
    ...(notices(draft, me, other, showing(other)) ? [me.id] : []),
    ...(notices(draft, other, me, shows) ? [other.id] : []),
  ].sort((a, b) => a - b);
}

/** Remember how two people came close. */
export function noteLook(draft: DraftState, meeting: Meeting, position: Position): GameEvent[] {
  const { between, aware: noticedBy } = meeting;
  const isSame = (one: Pick<Meeting, 'between'>) => one.between[0] === between[0] && one.between[1] === between[1];
  if (draft.meetings.some(isSame)) {
    draft.meetings = draft.meetings.map((one) => (isSame(one) ? meeting : one));
    // The same approach, so what was a near miss through a wall no longer counts as one.
    draft.contacts.splice(draft.contacts.findLastIndex(isSame), 1);
  } else {
    draft.meetings = [...draft.meetings, meeting];
  }
  for (const id of noticedBy) findAlive(draft, id, id === between[0] ? between[1] : between[0]);
  draft.contacts.push({ between, noticedBy, position, time: draft.time });

  const { playerId } = draft;
  if (!noticedBy.includes(playerId)) return [];
  const otherId = between[0] === playerId ? between[1] : between[0];
  return [{ type: 'contact', contestantId: playerId, otherId, position }];
}

/** Someone who took this person for dead sees that they are not. */
function findAlive(draft: DraftState, id: ContestantId, other: ContestantId): void {
  const { mind } = draft.contestants[id] as Contestant;
  if (mind && !isBelievedAlive(mind, other)) undergo(draft, id, 'knows-alive', other, { how: 'saw' });
}

/** What comes of it when people have just noticed each other. */
export function faceEachOther(draft: DraftState, met: readonly Meeting[]): GameEvent[] {
  const events: GameEvent[] = [];
  for (const { between, aware } of met) {
    const [a, b] = between;
    // An earlier one may have ended in a fight.
    if (!canSee(draft, draft.contestants[a] as Contestant, draft.contestants[b] as Contestant)) continue;
    if (![a, b].every((one) => isAlive(draft.contestants[one] as Contestant))) continue;
    // They were in it together just now, on different sides.
    if (haveJustFought(draft, a, b)) continue;
    const fight = draft.encounter?.fight ?? null;
    if ([a, b].every((one) => isInMelee(fight, one))) continue;
    if (isInteractive(draft) && between.includes(draft.playerId)) {
      events.push(...meetPlayer(draft, a === draft.playerId ? b : a));
    } else if (![a, b].some((one) => isFacingPlayer(draft, one))) {
      // Whoever is facing the player has no eyes for anyone else.
      events.push(...meet(draft, between, aware, fightBetween));
    }
  }
  return events;
}
