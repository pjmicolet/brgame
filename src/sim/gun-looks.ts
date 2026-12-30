import { CONFIG } from './config.ts';
import { addExperience } from './experiences.ts';
import { npcOf } from './factors.ts';
import { updateMind } from './groups.ts';
import { isGun } from './items.ts';
import { memoriesOf } from './memories.ts';
import type { Contestant, ContestantId, DraftState } from './types.ts';

/** Nobody can see whether someone else's gun is loaded, until it clicks. */

const hasSeenEmpty = ({ mind }: Contestant, id: ContestantId): boolean =>
  mind !== null && memoriesOf(mind).some(({ kind, who }) => kind === 'saw-empty' && who === id);

/** Someone with their guns as `me` takes them to be: loaded, unless they know better. */
export function asSeenBy(me: Contestant, other: Contestant): Contestant {
  const isKnown = !CONFIG.threats.hidesEmptyGuns || hasSeenEmpty(me, other.id);
  if (isKnown || !other.items.some(({ type }) => isGun(type))) return other;
  const items = other.items.map((item) => (isGun(item.type) ? { ...item, shots: CONFIG.fighting.shots[item.type] } : item));
  return { ...other, items };
}

/** They saw it fire, so what they knew of an empty gun no longer holds. */
export function noticeLoaded(draft: DraftState, id: ContestantId, shooter: ContestantId): void {
  const me = npcOf(draft, id);
  if (!me || !hasSeenEmpty(me, shooter)) return;
  updateMind(draft, id, (mind) => addExperience(mind, { kind: 'fired-after-all', who: shooter, how: 'saw', time: draft.time }));
}
