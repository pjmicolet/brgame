import { clockAt, startOfDay } from './clock.ts';
import { isAlive, isCountedDead } from './condition.ts';
import { addExperience } from './experiences.ts';
import { isBelievedAlive, isKnownAlive } from './memories.ts';
import type { ContestantId, DraftState, GameState, Knowledge } from './types.ts';

/** Who is aware of whom, and so knows that they are alive, whatever was read out at dawn. */

export const isAwareOf = ({ meetings }: GameState, id: ContestantId, of: ContestantId): boolean =>
  meetings.some(({ between, aware }) => between.includes(id) && between.includes(of) && aware.includes(id));

/** Someone sees or hears that this person is alive. They remember it if they took them for dead, or are about to hear that they are. */
export function learnAlive(draft: DraftState, id: ContestantId, other: ContestantId, how: Knowledge = 'saw'): void {
  const [me, one] = [draft.contestants[id], draft.contestants[other]];
  if (id === other || !me?.mind || !one || !isAlive(one)) return;
  const { mind } = me;
  const today = startOfDay(clockAt(draft.time).day);
  const isNews = !isBelievedAlive(mind, other) || (isCountedDead(one, 0, today) && !isKnownAlive(mind, other));
  if (!isNews) return;
  draft.contestants[id] = { ...me, mind: addExperience(mind, { kind: 'knows-alive', who: other, time: draft.time, how }) };
}
