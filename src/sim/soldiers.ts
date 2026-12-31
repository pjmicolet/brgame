import { required } from './assert.ts';
import { roomKindsOf } from './building.ts';
import { clockAt, hoursToTicks, startOfDay } from './clock.ts';
import { CONFIG } from './config.ts';
import { HARBOUR } from './harbour-plan.ts';
import { isHeldBySoldiers } from './large-places.ts';
import { describePlace, placeOfSite } from './places.ts';
import { deriveRng, nextInt, RNG_STREAM } from './rng.ts';
import type { Action, Contestant, GameState, HarbourRoomKind, HarbourView, RejectionReason, SoldierId, SoldierMove, Ticks } from './types.ts';

/** Where the soldiers of the harbour are. It follows from the time and the last alarm, so nothing has to be kept up while nobody is there. */

const RULES = CONFIG.harbour;
const ROOMS: readonly HarbourRoomKind[] = roomKindsOf(HARBOUR);
export const DUNES = 0;

const TICKS_PER_MINUTE = hoursToTicks(1 / 60);
const TICKS_PER_ROOM = hoursToTicks(RULES.secondsPerRoom / 3600);
/** Enough to walk from any room to any other. */
const CHANGE_OF_GUARD = ROOMS.length * TICKS_PER_ROOM;
const DAYLIGHT = hoursToTicks(CONFIG.time.duskHour - CONFIG.time.dawnHour);
const NIGHT = hoursToTicks(CONFIG.time.hoursPerDay) - DAYLIGHT;

export const kindOf = (room: number): HarbourRoomKind => required(ROOMS[room], `The harbour has no room ${room}`);
const roomOf = (kind: HarbourRoomKind): number => ROOMS.indexOf(kind);
export const QUAY = roomOf('quay');
const dutyOf = (soldier: SoldierId) => required(RULES.duties[soldier], `There is no soldier ${soldier}`);

/** The room someone is in, or null if they are not in the harbour. */
export function harbourRoomOf(state: GameState, { location }: Contestant): number | null {
  if (!location) return null;
  const site = state.sites.find(({ kind }) => isHeldBySoldiers(kind));
  return site && location.place === placeOfSite(site) ? location.room : null;
}

const playerRoom = (state: GameState): number | null =>
  harbourRoomOf(state, required(state.contestants[state.playerId], 'There is no player'));

export const isAtQuay = (state: GameState): boolean => playerRoom(state) === QUAY;

export const isAlarm = ({ harbour, time }: GameState): boolean => time < (harbour?.alarm?.until ?? 0);

export const healthOfSoldier = ({ harbour }: GameState, soldier: SoldierId): number =>
  RULES.soldier.health - (harbour?.wounds[soldier] ?? 0);

export const livingSoldiers = (state: GameState): SoldierId[] =>
  RULES.duties.map((_, soldier) => soldier).filter((soldier) => healthOfSoldier(state, soldier) > 0);

export const soldiersIn = (state: GameState, room: number): SoldierId[] =>
  livingSoldiers(state).filter((soldier) => roomOfSoldier(state, soldier) === room);

export function roomOfSoldier(state: GameState, soldier: SoldierId, time: Ticks = state.time): number {
  const alarm = state.harbour?.alarm;
  if (!alarm || time < alarm.since) return roomOnDuty(state, soldier, time);
  const start = required(alarm.from[soldier], `Soldier ${soldier} was nowhere`);
  if (time <= alarm.until) return roomOnTheWay(state, start, alarm.room, time - alarm.since);
  const backAt = alarm.until + CHANGE_OF_GUARD;
  if (time >= backAt) return roomOnDuty(state, soldier, time);
  const reached = roomOnTheWay(state, start, alarm.room, alarm.until - alarm.since);
  return roomOnTheWay(state, reached, roomOnDuty(state, soldier, backAt), time - alarm.until);
}

function roomOnDuty(state: GameState, soldier: SoldierId, time: Ticks): number {
  const { day } = clockAt(time);
  const post = roomOf(dutyOf(soldier).post);
  const sinceDawn = time - startOfDay(day);
  const sinceDusk = sinceDawn - DAYLIGHT;
  if (sinceDusk >= CHANGE_OF_GUARD) return roomOnRound(state.seed, soldier, sinceDusk);
  if (sinceDusk >= 0) return roomOnTheWay(state, post, roomOnRound(state.seed, soldier, CHANGE_OF_GUARD), sinceDusk);
  if (day === 1) return post;
  return roomOnTheWay(state, roomOnRound(state.seed, soldier, NIGHT - 1), post, sinceDawn);
}

/** The same every night, so that watching the soldiers pays off. */
function roomOnRound(seed: number, soldier: SoldierId, sinceDusk: Ticks): number {
  const { round } = dutyOf(soldier);
  const length = round.reduce((sum, [, minutes]) => sum + minutes, 0);
  const offset = nextInt(deriveRng(seed, RNG_STREAM.soldiers, soldier), length);
  const minute = (Math.floor(sinceDusk / TICKS_PER_MINUTE) + offset) % length;
  const rooms = round.flatMap(([room, minutes]) => Array.from({ length: minutes }, () => room));
  return roomOf(required(rooms[minute], `Soldier ${soldier} has no round`));
}

function roomOnTheWay(state: GameState, from: number, to: number, elapsed: Ticks): number {
  const way = wayBetween(state, from, to);
  return way[Math.min(way.length - 1, Math.floor(elapsed / TICKS_PER_ROOM))] as number;
}

/** The shortest way with both ends. Soldiers keep out of the dunes. */
function wayBetween(state: GameState, from: number, to: number): number[] {
  const site = required(state.sites.find(({ kind }) => isHeldBySoldiers(kind)), 'There is no harbour');
  const { rooms } = describePlace(state, placeOfSite(site));
  const ways = new Map([[from, [from]]]);
  // Maps iterate over entries added during the loop, so this visits every room, nearest first.
  for (const [room, way] of ways) {
    for (const next of rooms[room]?.doors ?? []) {
      if (next !== DUNES && !ways.has(next)) ways.set(next, [...way, next]);
    }
  }
  return required(ways.get(to), `No soldier can get from room ${from} to ${to}`);
}

export function checkSoldierAction(
  state: GameState,
  contestant: Contestant,
  action: Extract<Action, { type: 'watch-soldiers' | 'attack-soldier' }>,
): RejectionReason | null {
  if (contestant.id !== state.playerId) return 'invalid-action';
  const room = harbourRoomOf(state, contestant);
  if (action.type === 'attack-soldier' && !Number.isInteger(action.soldier)) return 'invalid-action';
  if (room === null) return 'not-in-location';
  const isPossible = action.type === 'watch-soldiers' ? room === DUNES : soldiersIn(state, room).includes(action.soldier);
  return isPossible ? null : 'out-of-reach';
}

/** Null if the player is not in the harbour. */
export function harbourView(state: GameState): HarbourView | null {
  const room = playerRoom(state);
  if (room === null) return null;
  const seen = room === DUNES ? livingSoldiers(state) : soldiersIn(state, room);
  const look = (id: SoldierId) => {
    const at = roomOfSoldier(state, id);
    return { id, room: at, roomKind: kindOf(at), isHurt: healthOfSoldier(state, id) < RULES.soldier.health };
  };
  return {
    isAlarm: isAlarm(state),
    canWatch: state.encounter === null && room === DUNES,
    soldiers: seen.map(look),
  };
}

/** Who went from room to room in this time, in order. */
export function movesBetween(state: GameState, start: Ticks, end: Ticks): SoldierMove[] {
  const moves: SoldierMove[] = [];
  for (let time = start + TICKS_PER_ROOM; time <= end; time += TICKS_PER_ROOM) {
    for (const soldier of livingSoldiers(state)) {
      const [from, to] = [roomOfSoldier(state, soldier, time - TICKS_PER_ROOM), roomOfSoldier(state, soldier, time)];
      if (from !== to) moves.push({ soldier, from: kindOf(from), to: kindOf(to), time });
    }
  }
  return moves;
}
