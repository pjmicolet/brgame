import { isAlive, perception, slowdown } from './condition.ts';
import { CONFIG } from './config.ts';
import { updateContacts } from './contacts.ts';
import { doorTaken, goThrough, roomsAround, wayDeeper, wayOut } from './doors.ts';
import { attackPlayer, end, fightBetween, isInteractive, runDown, seeThemRun } from './encounters.ts';
import { npcOf, type Npc } from './factors.ts';
import {
  breakOffFlight,
  comeAfter,
  dropFlight,
  enterRoom,
  flightOf,
  follow,
  forgetMeeting,
  isRunning,
  matesWith,
  patchFlight,
  startActivity,
  stopChase,
  takeMatesAlong,
  weighChasing,
} from './getaway.ts';
import { companionsOf, groupOf, record } from './groups.ts';
import { because } from './judge.ts';
import { canSee } from './noticing.ts';
import { nextInt } from './rng.ts';
import { haveJustFought, isFacingPlayer } from './sides.ts';
import { isOnGrid } from './walking.ts';
import type { Contestant, ContestantId, Door, DraftState, EncounterEnd, Flight, GameEvent, Reason } from './types.ts';

/**
 * Running from room to room in a large place, with someone behind or not. While the runner is in a
 * room, the pursuer is in the one before it. How it begins is in getaway.ts.
 *
 * NPCs on the run take their next door as soon as they come into a room. The player walks there tile by
 * tile. They are free to do anything else, but whatever takes time lets the pursuer catch up.
 */

const RULES = CONFIG.hospital.chase;

const someone = (draft: DraftState, id: ContestantId): Contestant => draft.contestants[id] as Contestant;
const isPlayer = (draft: DraftState, id: ContestantId): boolean => id === draft.playerId && isInteractive(draft);

/** Whether this is an NPC who is running after someone. */
export const isAfterSomeone = (draft: DraftState, id: ContestantId): boolean =>
  !isPlayer(draft, id) && (draft.flights?.some(({ pursuer }) => pursuer === id) ?? false);

const haveJoinedForces = (draft: DraftState, { runner, pursuer }: Flight): boolean =>
  pursuer !== null && (groupOf(draft, runner)?.members.includes(pursuer) ?? false);

function endChasesAmongCompanions(draft: DraftState): GameEvent[] {
  return (draft.flights ?? []).filter((flight) => haveJoinedForces(draft, flight)).flatMap(({ runner }) => {
    const events = callOff(draft, runner, 'let-go');
    dropFlight(draft, runner);
    return events;
  });
}

/** Before the clock moves on: let everyone who is after somebody keep up with what that person does. */
export function keepUp(draft: DraftState): GameEvent[] {
  const events = endChasesAmongCompanions(draft);
  for (const { runner } of draft.flights ?? []) {
    const flight = flightOf(draft, runner);
    if (!flight) continue;
    const me = someone(draft, runner);
    const isOver = !isAlive(me) || me.location === null || (!isPlayer(draft, runner) && !isRunning(me));
    if (isOver) {
      if (canStrikeAgain(draft, flight)) {
        events.push(...decideAgain(draft, flight));
        continue;
      }
      // Someone else has stopped them, or worse.
      events.push(...giveUp(draft, flight, isAlive(me)));
      dropFlight(draft, runner);
      continue;
    }
    const { pursuer } = flight;
    if (pursuer === null) {
      // Whoever stops running is no longer on the run.
      if (!isRunning(me)) events.push(...stopRunning(draft, flight));
      continue;
    }
    const { activity } = someone(draft, pursuer);
    if (activity?.action.type !== 'chase') {
      events.push(...giveUp(draft, flight, isAlive(someone(draft, pursuer))));
      continue;
    }
    const endsAt = me.activity?.endsAt ?? draft.time;
    if (isRunning(me)) {
      if (isOnGrid(me)) continue;
      const there = someone(draft, pursuer).location?.room;
      const isBehind = there === me.location?.room || there === doorTaken(draft, me);
      if (activity.endsAt !== endsAt || !isBehind) follow(draft, runner);
    } else {
      const caughtAt = draft.time + Math.max(1, Math.floor((endsAt - draft.time) / 2));
      if (activity.endsAt > caughtAt) draft.contestants[pursuer] = { ...someone(draft, pursuer), activity: { ...activity, endsAt: caughtAt } };
    }
  }
  return events;
}

/** Whoever is still in the room that they wanted to get out of can be noticed there after all. */
function stopRunning(draft: DraftState, { runner, from }: Flight): GameEvent[] {
  dropFlight(draft, runner);
  if (!isOnGrid(someone(draft, runner))) return [];
  draft.meetings = draft.meetings.filter(({ between }) => !(between.includes(runner) && between.includes(from)));
  return updateContacts(draft, runner);
}

/** Whether an NPC who has been stopped by someone else has their pursuer, another NPC, beside them. */
function canStrikeAgain(draft: DraftState, { runner, pursuer }: Flight): boolean {
  if (pursuer === null || isPlayer(draft, runner) || isPlayer(draft, pursuer)) return false;
  const [me, other] = [someone(draft, pursuer), someone(draft, runner)];
  const isFree = isAlive(me) && me.activity?.action.type === 'chase' && !isFacingPlayer(draft, pursuer) && !isFacingPlayer(draft, runner);
  return isFree && isAlive(other) && other.location !== null && canSee(draft, me, other) && !haveJustFought(draft, pursuer, runner);
}

/** They go for them after all, or leave it at that. Either way the chase is over. */
function decideAgain(draft: DraftState, { runner, pursuer: id, rooms }: Flight): GameEvent[] {
  const pursuer = id as ContestantId;
  const { isYes, reasons } = weighChasing(draft, npcOf(draft, pursuer) as Npc, someone(draft, runner), rooms, true);
  record(draft, pursuer, isYes ? 'caught-up' : 'stopped-chasing', [runner], isYes ? [] : reasons);
  stopChase(draft, runner);
  if (isYes) breakOffFlight(draft, runner);
  else dropFlight(draft, runner);
  if (!isYes) return [];
  record(draft, pursuer, 'attacked', [runner], reasons);
  return fightBetween(draft, pursuer, runner, false);
}

/** A chase ends because of something that has nothing to do with it. */
function giveUp(draft: DraftState, { runner, pursuer }: Flight, isWorthTelling: boolean): GameEvent[] {
  if (pursuer === null) return [];
  if (isWorthTelling) record(draft, pursuer, 'stopped-chasing', [runner], [because('someone-else-there', runner)]);
  return callOff(draft, runner, 'lost-them');
}

/** Nobody is after the runner any more. If it was the player, that is also the end of the encounter. */
function callOff(draft: DraftState, runner: ContestantId, how: EncounterEnd): GameEvent[] {
  const pursuer = flightOf(draft, runner)?.pursuer ?? null;
  stopChase(draft, runner);
  if (isPlayer(draft, runner)) dropFlight(draft, runner);
  const isTold = pursuer !== null && isPlayer(draft, pursuer) && draft.encounter?.stage === 'chase';
  return isTold ? end(draft, how) : [];
}

/** An NPC who is after someone is due to come into their room. */
export function closeIn(draft: DraftState, id: ContestantId): GameEvent[] {
  const flight = draft.flights?.find(({ pursuer }) => pursuer === id) as Flight;
  const runner = someone(draft, flight.runner);
  if (!isAlive(runner)) return callOff(draft, flight.runner, 'lost-them');
  // Someone who gets through the next door at this very moment has a chance: see `arrive`.
  if (doorTaken(draft, runner) !== null && runner.activity?.endsAt === draft.time) return [];
  return catchUp(draft, flight);
}

/** Someone has finished something. If they are on the run, see whether they are caught, lost or out. */
export function arrive(draft: DraftState, id: ContestantId): GameEvent[] {
  const flight = flightOf(draft, id);
  const me = someone(draft, id);
  // Whoever stands still has been seen to in `keepUp`, and the dead will be.
  if (!flight || !isAlive(me) || me.location?.cameFrom?.at !== draft.time) {
    if (flight && isAlive(me) && me.location === null) getOut(draft, flight);
    return [];
  }
  const { pursuer } = flight;
  const { room } = me.location;
  const rooms = flight.rooms + 1;
  patchFlight(draft, id, { rooms });
  for (const mate of companionsOf(draft, id)) {
    const { activity } = mate;
    if (activity?.action.type !== 'go' || activity.action.room !== room || activity.endsAt !== draft.time) continue;
    enterRoom(draft, mate.id, room);
  }
  if (pursuer === null) {
    forgetMeeting(draft, id, flight.from);
    // The player does as they like from here on, and companions find whoever leads them.
    if (isPlayer(draft, id) || isLed(draft, me)) dropFlight(draft, id);
    else runOn(draft, id, wayOut(draft, me, me.location.cameFrom.room));
    return [];
  }

  const chaser = someone(draft, pursuer);
  if (chaser.location?.room === room) return catchUp(draft, flight);
  if (isOnGrid(me)) comeAfter(draft, me, pursuer, me.location.cameFrom.room);
  if (nextInt(draft.rng, 100) < caughtOdds(me, chaser)) return catchUp(draft, flight);
  const here = roomsAround(draft, me)[room];
  const isDeadEnd = !here?.canLeave && (here?.doors.length ?? 0) < 2;
  const isLost = nextInt(draft.rng, 100) < RULES.lostPercent * rooms;
  const isPlayersLast = isPlayer(draft, pursuer) && rooms >= RULES.mostRooms;
  if (!isDeadEnd && (isLost || isPlayersLast)) {
    record(draft, pursuer, 'lost-them', [id]);
    return shakeOff(draft, id, 'lost-them');
  }
  const why = reasonsToStop(draft, flight, rooms);
  if (why) {
    record(draft, pursuer, 'stopped-chasing', [id], why);
    return shakeOff(draft, id, 'let-go');
  }
  if (isPlayer(draft, id)) {
    const isHeard = nextInt(draft.rng, 10_000) < RULES.hearPercent * perception(me, draft.time);
    return isHeard ? [{ type: 'heard-footsteps', contestantId: id, room: me.location.cameFrom.room }] : [];
  }

  const behind = chaser.location?.room ?? null;
  const next = wayOut(draft, me, behind) ?? wayDeeper(draft, me, behind);
  // There is nowhere left to run.
  if (next === null) return catchUp(draft, flight);
  runOn(draft, id, next);
  const entered = comeIn(draft, pursuer, room);
  if (next === 'outside') {
    record(draft, id, 'got-out', [pursuer]);
    return [...entered, ...callOff(draft, id, 'they-got-out')];
  }
  follow(draft, id);
  if (!isPlayer(draft, pursuer)) return [];
  // It is up to the player again whether to go on.
  draft.contestants[pursuer] = { ...someone(draft, pursuer), activity: null };
  return [...entered, ...seeThemRun(draft, id)];
}

/** The chance in percent that someone is caught as they come into a room. */
export function caughtOdds(runner: Contestant, chaser: Contestant): number {
  const { percent, slowedPercent, least, most } = RULES.caught;
  return Math.min(most, Math.max(least, percent + slowedPercent * (slowdown(runner) - slowdown(chaser))));
}

/** Why an NPC gives up on it by now, or null if they go on. The player decides for themselves. */
function reasonsToStop(draft: DraftState, { runner, pursuer }: Flight, rooms: number): readonly Reason[] | null {
  const me = npcOf(draft, pursuer as ContestantId);
  if (!me) return null;
  if (rooms >= RULES.mostRooms) return [because('long-chase', runner)];
  const { isYes, reasons } = weighChasing(draft, me as Npc, someone(draft, runner), rooms, true);
  return isYes ? null : reasons;
}

/** Someone on the run has nobody behind them any more. An NPC runs on without knowing. */
function shakeOff(draft: DraftState, id: ContestantId, how: EncounterEnd): GameEvent[] {
  if (isPlayer(draft, id)) return callOff(draft, id, how);
  const me = someone(draft, id);
  const pursuer = flightOf(draft, id)?.pursuer as ContestantId;
  const behind = me.location?.cameFrom?.room ?? null;
  runOn(draft, id, wayOut(draft, me, behind) ?? wayDeeper(draft, me, behind));
  // The player sees the room, and that nobody is there any more.
  const entered = isPlayer(draft, pursuer) ? comeIn(draft, pursuer, me.location?.room as number) : [];
  return [...entered, ...callOff(draft, id, how)];
}

/** Whether someone's leader is in the same building. */
function isLed(draft: DraftState, { id, location }: Contestant): boolean {
  const leader = groupOf(draft, id)?.leader ?? id;
  return leader !== id && someone(draft, leader).location?.place === location?.place;
}

/** Have an NPC take the next door. Null if there is none, and they stay where they are. */
function runOn(draft: DraftState, id: ContestantId, door: Door | null): void {
  if (door === null) return dropFlight(draft, id);
  startActivity(draft, id, goThrough(door));
  takeMatesAlong(draft, id);
}

/** Whoever is after someone comes into a room, along with their companions. */
function comeIn(draft: DraftState, pursuer: ContestantId, room: number): GameEvent[] {
  for (const { id } of matesWith(draft, pursuer)) enterRoom(draft, id, room);
  const isNew = someone(draft, pursuer).location?.room !== room;
  enterRoom(draft, pursuer, room);
  return isNew && isPlayer(draft, pursuer) ? [{ type: 'changed-room', contestantId: pursuer, room }] : [];
}

/** Someone on the run has left the building. The two do not meet again until they have been well apart. */
function getOut(draft: DraftState, { runner, pursuer }: Flight): void {
  if (pursuer !== null) {
    record(draft, runner, 'got-out', [pursuer]);
    const { meetings } = draft;
    stopChase(draft, runner);
    draft.meetings = meetings;
  }
  dropFlight(draft, runner);
}

/** The pursuer has got hold of them, and strikes first. */
function catchUp(draft: DraftState, flight: Flight): GameEvent[] {
  const { runner, reasons } = flight;
  const pursuer = flight.pursuer as ContestantId;
  if (haveJoinedForces(draft, flight)) return callOff(draft, runner, 'let-go');
  // With someone else there, they think better of it.
  if (isPlayer(draft, runner) && draft.encounter) {
    record(draft, pursuer, 'stopped-chasing', [runner], [because('someone-else-there', draft.encounter.other)]);
    return callOff(draft, runner, 'let-go');
  }
  const entered = comeIn(draft, pursuer, someone(draft, runner).location?.room as number);
  stopChase(draft, runner);
  breakOffFlight(draft, runner);
  record(draft, pursuer, 'caught-up', [runner]);
  if (isPlayer(draft, pursuer)) return [...entered, ...runDown(draft, runner)];
  if (isPlayer(draft, runner)) return attackPlayer(draft, pursuer, true, reasons, true);
  record(draft, pursuer, 'attacked', [runner], reasons);
  return fightBetween(draft, pursuer, runner, true, true);
}
