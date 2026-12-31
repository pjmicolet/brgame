import { required } from './assert.ts';
import type { LeaveByBoat } from './boat.ts';
import { isBesidePlayer } from './companion-reach.ts';
import { kill } from './run.ts';
import type { DraftState, GameEvent } from './types.ts';

/** The boat leaves with the player and whoever was chosen and is still beside them. A live collar goes off at sea. */
export function putToSea(draft: DraftState, { with: chosen }: LeaveByBoat): GameEvent[] {
  const { playerId: contestantId } = draft;
  const aboard = chosen.filter((id) => isBesidePlayer(draft, id));
  draft.aboard = aboard;
  const left: GameEvent = { type: 'left-by-boat', contestantId, with: aboard };
  const { collar } = required(draft.contestants[contestantId], 'There is no player');
  return [left, ...(collar === 'live' ? kill(draft, contestantId, 'detonation') : [])];
}
