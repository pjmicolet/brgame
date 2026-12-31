import { fire, land, someone, type Blow } from './blows.ts';
import { isAlive } from './condition.ts';
import { CONFIG } from './config.ts';
import { isAsleep } from './factors.ts';
import { companionsOf } from './groups.ts';
import { soundAlarm } from './soldier-fire.ts';
import { harbourRoomOf, healthOfSoldier, isAlarm } from './soldiers.ts';
import type { ContestantId, DraftState, GameEvent, SoldierId } from './types.ts';
import { bestWeapon, profileOf } from './violence.ts';

const { fighting, health: maxHealth } = CONFIG.harbour.soldier;

/** The player and every companion in the room strike or shoot once, which raises the alarm. If there was none, the player's blow is a surprise. */
export function attackSoldier(draft: DraftState, soldier: SoldierId): GameEvent[] {
  const { playerId } = draft;
  const player = someone(draft, playerId);
  const room = harbourRoomOf(draft, player);
  if (room === null) return [];
  const fighters = [player, ...companionsOf(draft, playerId)].filter((one) => isAlive(one) && !isAsleep(one) && harbourRoomOf(draft, one) === room);
  const wasAlarm = isAlarm(draft);
  const events: GameEvent[] = [];
  for (const { id: by } of fighters) {
    if (healthOfSoldier(draft, soldier) <= 0) break;
    const { weapon, result, damage, isEmpty } = strikeSoldier(draft, by, !wasAlarm && by === playerId);
    wound(draft, soldier, damage);
    events.push({ type: 'soldier-struck', contestantId: playerId, soldier, by, weapon, result, isEmpty });
    if (healthOfSoldier(draft, soldier) <= 0) events.push({ type: 'soldier-killed', contestantId: playerId, soldier, by });
  }
  soundAlarm(draft, room);
  return events;
}

function strikeSoldier(draft: DraftState, by: ContestantId, isSurprise: boolean): Blow {
  const me = someone(draft, by);
  const weapon = bestWeapon(me);
  const shotsLeft = fire(draft, by, weapon, profileOf(me.items, weapon).tries);
  return land(draft.rng, me, { stats: { fighting }, maxHealth }, weapon, shotsLeft, isSurprise ? 'critical' : null);
}

function wound(draft: DraftState, soldier: SoldierId, damage: number): void {
  const { wounds, alarm } = draft.harbour ?? { wounds: {}, alarm: null };
  draft.harbour = { alarm, wounds: { ...wounds, [soldier]: (wounds[soldier] ?? 0) + damage } };
}
