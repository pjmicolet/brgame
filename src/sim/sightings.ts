import { hoursToTicks } from './clock.ts';
import { CONFIG } from './config.ts';
import type { ContestantId, GameState, Position } from './types.ts';
import { isAtBase } from './violence.ts';

/** The last time someone noticed another person, not long ago. Everyone saw everyone leave the base. */
export function lastSighting(state: GameState, id: ContestantId, of: ContestantId): { position: Position; time: number } | undefined {
  const since = state.time - hoursToTicks(CONFIG.encounters.newsHours);
  return state.contacts.findLast(
    ({ between, noticedBy, position, time }) =>
      noticedBy.includes(id) && between.includes(of) && time >= since && !isAtBase(state, position),
  );
}
