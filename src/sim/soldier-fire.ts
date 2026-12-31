import { someone } from './blows.ts';
import { interrupt } from './actions.ts';
import { clockAt, hoursToTicks } from './clock.ts';
import { isAlive } from './condition.ts';
import { CONFIG } from './config.ts';
import { interruptPlayer } from './encounters/beginning.ts';
import { isAsleep } from './factors.ts';
import { companionsOf } from './groups.ts';
import { showing, type Showing } from './noticing.ts';
import { between, nextInt } from './rng.ts';
import { kill } from './run.ts';
import { DUNES, harbourRoomOf, isAlarm, livingSoldiers, roomOfSoldier, soldiersIn } from './soldiers.ts';
import type { Contestant, ContestantId, DraftState, GameEvent, GameState, SoldierId, Ticks } from './types.ts';

/** Soldiers of the harbour who notice the player's group, sound the alarm, and shoot. */

const RULES = CONFIG.harbour;
const TICKS_BETWEEN_LOOKS = hoursToTicks(RULES.secondsBetweenLooks / 3600);
const ALARM_TICKS = hoursToTicks(RULES.alarmMinutes / 60);

/** When the soldiers next look, with what the player does until then and where they started. */
export interface Glance {
  time: Ticks;
  shows: Showing;
  room: number;
  isAlarm: boolean;
}

/** Null while the player is not in the harbour. */
export function planGlance(state: GameState): Glance | null {
  const player = someone(state, state.playerId);
  const room = harbourRoomOf(state, player);
  if (room === null || !player.activity) return null;
  const { startedAt, endsAt } = player.activity;
  const looksDone = Math.floor((state.time - startedAt) / TICKS_BETWEEN_LOOKS);
  const nextLook = startedAt + (looksDone + 1) * TICKS_BETWEEN_LOOKS;
  const alarmEnds = isAlarm(state) ? (state.harbour?.alarm?.until ?? Infinity) : Infinity;
  return { time: Math.min(endsAt, nextLook, alarmEnds), shows: showing(player), room, isAlarm: isAlarm(state) };
}

export function takeGlance(draft: DraftState, glance: Glance): GameEvent[] {
  const contestantId = draft.playerId;
  const player = someone(draft, contestantId);
  if (draft.time !== glance.time || !isAlive(player)) return [];
  const isGone = harbourRoomOf(draft, player) === null;
  if (!glance.isAlarm) return isGone ? [] : lookAround(draft, glance.shows);
  if (isGone) endAlarm(draft);
  const events = isGone ? [] : openFire(draft, glance);
  return isAlarm(draft) ? events : [...events, { type: 'alarm-over', contestantId }];
}

/** The player and companions where soldiers can see them. */
const groupIn = (state: GameState, room: number): Contestant[] => (room === DUNES ? [] : membersIn(state, room));

function membersIn(state: GameState, room: number | null): Contestant[] {
  const { playerId } = state;
  return [someone(state, playerId), ...companionsOf(state, playerId)].filter((one) => isAlive(one) && harbourRoomOf(state, one) === room);
}

/** Those in his room, or else those who are just running out of it with the player. */
function targetsOf(state: GameState, soldier: SoldierId, roomBefore: number): Contestant[] {
  const room = roomOfSoldier(state, soldier);
  const here = groupIn(state, room);
  if (here.length > 0 || room !== roomBefore) return here;
  return membersIn(state, harbourRoomOf(state, someone(state, state.playerId)));
}

/** The first soldier to notice anyone sounds the alarm. */
function lookAround(draft: DraftState, shows: Showing): GameEvent[] {
  const { day, night } = RULES.noticePercent;
  const usual = clockAt(draft.time).isNight ? night : day;
  const odds = usual * CONFIG.contact.conspicuousPercent[shows];
  for (const soldier of livingSoldiers(draft)) {
    const room = roomOfSoldier(draft, soldier);
    const noticed = groupIn(draft, room).find(() => nextInt(draft.rng, 10_000) < odds);
    if (!noticed) continue;
    soundAlarm(draft, room);
    return [{ type: 'soldier-noticed', contestantId: draft.playerId, soldier, who: noticed.id }, ...interruptPlayer(draft)];
  }
  return [];
}

function openFire(draft: DraftState, glance: Glance): GameEvent[] {
  const seenIn = whereSeen(draft, glance.room);
  const hitPercent = RULES.rifle.hitPercent[glance.shows === 'walking' ? 'moving' : 'still'];
  const shots = livingSoldiers(draft).flatMap((soldier) => {
    const targets = targetsOf(draft, soldier, glance.room);
    const target = targets.length > 0 ? targets[nextInt(draft.rng, targets.length)] : undefined;
    return target ? shoot(draft, soldier, target.id, hitPercent) : [];
  });
  if (seenIn !== null) soundAlarm(draft, seenIn);
  const isLeaving = someone(draft, draft.playerId).activity?.action.type === 'leave-by-boat';
  return shots.length > 0 && !isLeaving ? [...shots, ...interruptPlayer(draft)] : shots;
}

/** A soldier also sees which way the player leaves his room. Null if nobody sees any of the group. */
function whereSeen(state: GameState, roomBefore: number): number | null {
  const room = harbourRoomOf(state, someone(state, state.playerId));
  const isPlayerSeen = room !== null && room !== DUNES && [room, roomBefore].some((one) => soldiersIn(state, one).length > 0);
  if (isPlayerSeen) return room;
  const rooms = livingSoldiers(state).map((soldier) => roomOfSoldier(state, soldier));
  return rooms.find((one) => groupIn(state, one).length > 0) ?? null;
}

function shoot(draft: DraftState, soldier: SoldierId, target: ContestantId, hitPercent: number): GameEvent[] {
  const contestantId = draft.playerId;
  if (nextInt(draft.rng, 100) >= hitPercent) return [{ type: 'soldier-shot', contestantId, soldier, target, damage: null }];
  const { spreadPercent } = CONFIG.fighting;
  const damage = Math.round((RULES.rifle.damage * between(draft.rng, 100 - spreadPercent, 100 + spreadPercent)) / 100);
  const shot: GameEvent = { type: 'soldier-shot', contestantId, soldier, target, damage };
  const victim = someone(draft, target);
  if (victim.health > damage) {
    const awake = isAsleep(victim) ? interrupt(victim, draft.time).contestant : victim;
    draft.contestants[target] = { ...awake, health: awake.health - damage };
    return [shot];
  }
  const player = someone(draft, contestantId);
  if (target !== contestantId && player.location?.room === victim.location?.room) draft.seenDead = [...draft.seenDead, target];
  return [shot, ...kill(draft, target, 'soldiers')];
}

/** From now on they come to this room, or keep coming if they already do. */
export function soundAlarm(draft: DraftState, room: number): void {
  const until = draft.time + ALARM_TICKS;
  const { wounds, alarm } = draft.harbour ?? { wounds: {}, alarm: null };
  if (alarm && isAlarm(draft) && alarm.room === room) {
    draft.harbour = { wounds, alarm: { ...alarm, until } };
    return;
  }
  const from = RULES.duties.map((_, soldier) => roomOfSoldier(draft, soldier));
  draft.harbour = { wounds, alarm: { room, since: draft.time, from, until } };
}

function endAlarm(draft: DraftState): void {
  const { harbour, time } = draft;
  if (harbour?.alarm) draft.harbour = { ...harbour, alarm: { ...harbour.alarm, until: time } };
}
