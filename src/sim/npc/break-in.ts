import { chanceToOpen, waysToOpen } from '../break-in.ts';
import { CONFIG } from '../config.ts';
import type { Visit } from '../types.ts';
import { act, type Context, type Decision } from './context.ts';

/** Null if they have no keys, and either need nothing from that room or have given up on the door. */
export function openLockedDoor(ctx: Context, visit: Visit, room: number): Decision | null {
  const { mind, view } = ctx;
  const ways = waysToOpen(view.me, room);
  const unlocking = ways.find(({ way }) => way === 'unlock');
  if (unlocking) return act(ctx, unlocking);
  const { doorTries = 0 } = visit;
  if (visit.kind !== 'medicine' || doorTries >= CONFIG.locks.npcTries) return null;
  const [best] = ways.sort((a, b) => chanceToOpen(view.me, b) - chanceToOpen(view.me, a));
  if (!best) return null;
  mind.visit = { ...visit, doorTries: doorTries + 1 };
  return act(ctx, best);
}
