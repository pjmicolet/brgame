import { hasDeparted, isAlive } from './condition.ts';
import { CONFIG } from './config.ts';
import { distance } from './map.ts';
import type { Contestant, ContestantId, DraftState, GameEvent, GameState } from './types.ts';

/** Everyone who is close enough for this contestant to know they are there. */
export function nearbyContestants(state: GameState, id: ContestantId): Contestant[] {
  const me = state.contestants[id];
  if (!me) return [];
  return state.contestants.filter(
    (other) =>
      other.id !== id &&
      isAlive(other) &&
      hasDeparted(other, state.time) &&
      distance(other.position, me.position) <= CONFIG.contact.distance,
  );
}

/**
 * Bring meetings up to date after a contestant left the base or moved. A meeting ends a little
 * further apart than it starts, so two people at the edge of range do not keep meeting.
 */
export function updateContacts(draft: DraftState, id: ContestantId): GameEvent[] {
  const me = draft.contestants[id] as Contestant;
  if (!isAlive(me)) return [];
  const { position } = me;
  const meetings = draft.meetings.filter(([a, b]) => {
    if (a !== id && b !== id) return true;
    const other = draft.contestants[a === id ? b : a] as Contestant;
    return distance(other.position, position) <= CONFIG.contact.endDistance;
  });

  const events: GameEvent[] = [];
  for (const { id: other } of nearbyContestants(draft, id)) {
    const [low, high] = [Math.min(id, other), Math.max(id, other)];
    if (meetings.some(([a, b]) => a === low && b === high)) continue;
    meetings.push([low, high]);
    draft.contacts.push({ between: [low, high], position, time: draft.time });
    const { playerId } = draft;
    if (id !== playerId && other !== playerId) continue;
    const otherId = id === playerId ? other : id;
    events.push({ type: 'contact', contestantId: playerId, otherId, position });
  }
  draft.meetings = meetings;
  return events;
}
