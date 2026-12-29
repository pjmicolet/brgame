import { CONFIG } from './config.ts';
import { npcOf } from './factors.ts';
import { isGun } from './items.ts';
import { undergo } from './lives.ts';
import type { Contestant, ContestantId, DraftState } from './types.ts';

/** Nobody can see whether someone else's gun is loaded, until it clicks. */

const hasSeenEmpty = ({ mind }: Contestant, id: ContestantId): boolean =>
  mind?.memories.some(({ kind, who }) => kind === 'saw-empty' && who === id) ?? false;

/** Someone with their guns as `me` takes them to be: loaded, unless they know better. */
export function asSeenBy(me: Contestant, other: Contestant): Contestant {
  const isKnown = !CONFIG.threats.hidesEmptyGuns || hasSeenEmpty(me, other.id);
  if (isKnown || !other.items.some(({ type }) => isGun(type))) return other;
  const items = other.items.map((item) => (isGun(item.type) ? { ...item, shots: CONFIG.fighting.shots[item.type] } : item));
  return { ...other, items };
}

export function noticeEmpty(draft: DraftState, id: ContestantId, shooter: ContestantId): void {
  if (CONFIG.threats.hidesEmptyGuns && npcOf(draft, id)) undergo(draft, id, 'saw-empty', shooter);
}
