import { record, updateMind } from './groups.ts';
import { npcIn } from './encounters/basics.ts';
import type { ContestantId, DraftState } from './types.ts';

/** Note that they set out for a large place or came out of it, and why. */
export function recordVisit(draft: DraftState, id: ContestantId): void {
  const { deed } = npcIn(draft, id).mind;
  if (deed?.type !== 'headed-for-large-place' && deed?.type !== 'left-large-place') return;
  updateMind(draft, id, (mind) => ({ ...mind, deed: null }));
  record(draft, id, deed.type, [], deed.reasons, { visit: deed.visit, site: deed.site });
}
