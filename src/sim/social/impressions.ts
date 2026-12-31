import { learnAlive } from '../awareness.ts';
import { firstImpression } from '../character.ts';
import { CONFIG } from '../config.ts';
import { type Npc, npcOf } from '../factors.ts';
import { getToKnow } from '../feelings.ts';
import { areCompanions, updateMind } from '../groups.ts';
import { memoriesAbout } from '../memories.ts';
import { deriveRng, RNG_STREAM } from '../rng.ts';
import type { ContestantId, DraftState } from '../types.ts';

/** Someone deals with another person: they know that they are alive, and get an impression if they had none. */
export function impress(draft: DraftState, id: ContestantId, other: ContestantId): void {
  learnAlive(draft, id, other);
  updateMind(draft, id, (mind) => {
    // Always the same for the same two people, even if they forget each other in between.
    const rng = () => deriveRng(draft.seed, RNG_STREAM.impressions, id, other);
    const known = getToKnow(mind, other, () => firstImpression(rng(), mind.traits));
    if (known === mind) return mind;
    const ties = draft.contestants[id]?.ties ?? [];
    const isPassing = (stranger: ContestantId) =>
      stranger !== other &&
      stranger !== draft.playerId &&
      !ties.some((tie) => tie.with === stranger) &&
      !areCompanions(draft, id, stranger) &&
      memoriesAbout(mind, stranger).length === 0;
    const passing = known.feelings.filter(({ toward }) => isPassing(toward));
    if (passing.length <= CONFIG.character.strangersRemembered) return known;
    return { ...known, feelings: known.feelings.filter((feeling) => feeling !== passing[0]) };
  });
}

/** Someone is spoken to by a person whom they may not have noticed yet. */
export function beSpokenTo(draft: DraftState, id: ContestantId, by: ContestantId): Npc {
  draft.meetings = draft.meetings.map((meeting) =>
    meeting.between.includes(id) && meeting.between.includes(by) ? { ...meeting, aware: meeting.between } : meeting,
  );
  impress(draft, id, by);
  return npcOf(draft, id) as Npc;
}
