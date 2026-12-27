import { hasDeparted, isAlive, perception } from './condition.ts';
import { CONFIG } from './config.ts';
import { distance, terrainAt } from './map.ts';
import { buildingOf } from './places.ts';
import { nextInt } from './rng.ts';
import type {
  Action,
  Contestant,
  ContestantId,
  DraftState,
  GameEvent,
  GameState,
  Meeting,
} from './types.ts';

const isClose = (a: Contestant, b: Contestant): boolean =>
  distance(a.position, b.position) <= CONFIG.contact.distance;

const isFriendOf = ({ ties }: Contestant, { id }: Contestant): boolean =>
  ties.some((tie) => tie.with === id && tie.kind !== 'ex' && tie.kind !== 'rival');

/** Walls between them: only people in the same room of a building can see each other. */
function isWalledOff(state: GameState, a: Contestant, b: Contestant): boolean {
  const [placeA, placeB] = [buildingOf(state, a), buildingOf(state, b)];
  if (placeA === null && placeB === null) return false;
  return placeA !== placeB || a.location?.room !== b.location?.room;
}

/** Everyone close by whom this contestant has noticed. */
export function nearbyContestants(state: GameState, id: ContestantId): Contestant[] {
  const me = state.contestants[id];
  if (!me) return [];
  return state.meetings
    .filter(({ between, aware }) => between.includes(id) && aware.includes(id))
    .map(({ between: [a, b] }) => state.contestants[a === id ? b : a] as Contestant)
    .filter((other) => isAlive(other) && isClose(me, other) && !isWalledOff(state, me, other))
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
  for (const other of draft.contestants) {
    if (other.id === id || !isAlive(other) || !hasDeparted(other, draft.time)) continue;
    if (!isClose(me, other)) continue;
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
    // Whoever sees a friend makes themselves known.
    const isKnown = noticedBy.length > 0 && isFriendOf(me, other);
    const aware = isKnown ? between : noticedBy;
    const meeting: Meeting = { between, aware, hasLooked: !isApart };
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
  return events;
}

type Showing = keyof typeof CONFIG.contact.conspicuousPercent;

/** What someone who has not just moved looks like to others. */
function showing({ activity }: Contestant): Showing {
  const SHOWS: Record<Action['type'], Showing> = {
    move: 'walking',
    enter: 'searching',
    inspect: 'searching',
    go: 'searching',
    leave: 'searching',
    search: 'searching',
    scan: 'resting',
    rest: 'resting',
    eat: 'resting',
    sleep: 'sleeping',
  };
  return activity ? SHOWS[activity.action.type] : 'resting';
}

function notices(draft: DraftState, observer: Contestant, other: Contestant, seen: Showing): boolean {
  if (observer.activity?.action.type === 'sleep') return false;
  const { noticePercent, mostPercent, conspicuousPercent, openPercent } = CONFIG.contact;
  const terrain = terrainAt(draft.map, other.position);
  const open = buildingOf(draft, other) !== null ? openPercent.room : openPercent[terrain];
  const odds =
    (noticePercent * perception(observer, draft.time) * conspicuousPercent[seen] * open) / 1_000_000;
  return nextInt(draft.rng, 10_000) < 100 * Math.min(mostPercent, odds);
}
