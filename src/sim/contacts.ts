import { hasDeparted, isAlive } from './condition.ts';
import { CONFIG } from './config.ts';
import { areCompanions } from './groups.ts';
import { fightBetween, isInteractive, meetPlayer } from './encounters.ts';
import { distance } from './map.ts';
import { canSee, isClose, isWalledOff, notices, showing } from './noticing.ts';
import { haveJustFought, isFacingPlayer, isInMelee } from './sides.ts';
import { meet } from './social.ts';
import type {
  Contestant,
  ContestantId,
  DraftState,
  GameEvent,
  GameState,
  Meeting,
} from './types.ts';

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
 * well apart again. Walls put this off until they are in the same room.
 */
export function updateContacts(draft: DraftState, id: ContestantId, isLeavingBase = false): GameEvent[] {
  const me = draft.contestants[id] as Contestant;
  if (!isAlive(me)) return [];
  const { position } = me;
  const meetings = draft.meetings.filter(({ between: [a, b] }) => {
    if (a !== id && b !== id) return true;
    const other = draft.contestants[a === id ? b : a] as Contestant;
    return distance(other.position, position) <= CONFIG.contact.endDistance;
  });

  const events: GameEvent[] = [];
  const met: Meeting[] = [];
  for (const other of draft.contestants) {
    if (other.id === id || !isAlive(other) || !hasDeparted(other, draft.time)) continue;
    // Companions know where they are.
    if (!isClose(me, other) || areCompanions(draft, id, other.id)) continue;
    const between = [Math.min(id, other.id), Math.max(id, other.id)] as const;
    const index = meetings.findIndex((m) => m.between[0] === between[0] && m.between[1] === between[1]);
    const current = meetings[index];
    const isApart = isWalledOff(draft, me, other);
    if (current && (current.hasLooked || isApart)) continue;

    const mine = isLeavingBase ? 'leavingBase' : 'walking';
    const noticedBy = isApart
      ? []
      : [
          ...(notices(draft, me, other, showing(other)) ? [id] : []),
          ...(notices(draft, other, me, mine) ? [other.id] : []),
        ].sort((a, b) => a - b);
    const meeting: Meeting = { between, aware: noticedBy, hasLooked: !isApart };
    if (noticedBy.length > 0) met.push(meeting);
    if (current) {
      meetings[index] = meeting;
      // The same approach, so what was a near miss through a wall no longer counts as one.
      const isSame = ({ between: [a, b] }: { between: Meeting['between'] }) =>
        a === between[0] && b === between[1];
      draft.contacts.splice(draft.contacts.findLastIndex(isSame), 1);
    } else {
      meetings.push(meeting);
    }
    draft.contacts.push({ between, noticedBy, position, time: draft.time });

    const { playerId } = draft;
    if (!noticedBy.includes(playerId)) continue;
    const otherId = id === playerId ? other.id : id;
    events.push({ type: 'contact', contestantId: playerId, otherId, position });
  }
  draft.meetings = meetings;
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
