import { CONFIG } from './config.ts';
import { npcOf } from './factors.ts';
import { updateMind } from './groups.ts';
import { isGun } from './items.ts';
import { undergo } from './lives.ts';
import type { Contestant, ContestantId, DraftState, Memory } from './types.ts';

/** Nobody can see whether someone else's gun is loaded, until it clicks. */

const isAboutEmpty = ({ kind, who }: Memory, id: ContestantId): boolean => kind === 'saw-empty' && who === id;

const hasSeenEmpty = ({ mind }: Contestant, id: ContestantId): boolean =>
  mind?.memories.some((memory) => isAboutEmpty(memory, id)) ?? false;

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

/** They saw it fire, so what they knew of an empty gun no longer holds. */
export function noticeLoaded(draft: DraftState, id: ContestantId, shooter: ContestantId): void {
  const me = npcOf(draft, id);
  if (!me || !hasSeenEmpty(me, shooter)) return;
  updateMind(draft, id, (mind) => ({ ...mind, memories: mind.memories.filter((memory) => !isAboutEmpty(memory, shooter)) }));
}
