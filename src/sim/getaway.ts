import { actionCost, interrupt, intoRoom } from './actions.ts';
import { clockAt, hoursToTicks, startOfDay } from './clock.ts';
import { isAlive, slowdown } from './condition.ts';
import { CONFIG } from './config.ts';
import { doorTaken, goThrough, nextDoor, wayDeeper, wayOut } from './doors.ts';
import { fromFeelings, isAsleep, npcOf, type Npc } from './factors.ts';
import { companionsOf, groupOf, record } from './groups.ts';
import { because, judge, type Factor, type Verdict } from './judge.ts';
import { endViolence } from './modifiers.ts';
import { refusesToKill } from './qualities.ts';
import { isLarge } from './large-places.ts';
import { distance, siteAt } from './map.ts';
import { explore } from './paths.ts';
import { doorsFrom } from './places.ts';
import { nextInt } from './rng.ts';
import { isFacingPlayer } from './sides.ts';
import { isOnGrid } from './walking.ts';
import type { Action, Activity, Contestant, ContestantId, Door, DraftState, EncounterAction, Flight, GameState, Position } from './types.ts';
import { attackFactors, lossOf, refusal, situation, weighAttacking } from './violence.ts';
import { isInAnnouncedZone } from './in-zone.ts';

/**
 * Getting away from people, and other things to do about them that take time. In a large place that
 * means running from room to room. What happens on the way is in chase.ts.
 */

const RULES = CONFIG.hospital.chase;

const someone = (state: GameState, id: ContestantId): Contestant => state.contestants[id] as Contestant;

export function startActivity(draft: DraftState, id: ContestantId, action: Action, to?: Position): void {
  const contestant = draft.contestants[id] as Contestant;
  const endsAt = draft.time + actionCost(contestant, action);
  // Wherever they were heading, that way no longer starts here.
  const mind = to && contestant.mind ? { ...contestant.mind, route: '' } : contestant.mind;
  const activity = { action: { ...action }, startedAt: draft.time, endsAt, ...(to && { to }) };
  draft.contestants[id] = { ...contestant, mind, activity };
}

/**
 * Start off for a place out of the way of someone, and out of danger if possible. In a large place
 * NPCs take one of the doors. The player is on the run from here on, but has to do the walking.
 */
export function getAway(
  draft: DraftState,
  id: ContestantId,
  from: ContestantId,
  type: 'slip-away' | 'flee',
): void {
  const isWalking = isOnGrid(someone(draft, id));
  const room = !isWalking && isInLargePlace(draft, someone(draft, id)) ? firstDoor(draft, id, from) : undefined;
  const before = flightOf(draft, id);
  if (before?.pursuer != null) {
    if (room === 'outside') record(draft, id, 'got-out', [before.pursuer]);
    else record(draft, before.pursuer, 'stopped-chasing', [id], [because('someone-else-there', from)]);
    stopChase(draft, id);
  }
  if (isWalking || typeof room === 'number') {
    breakOffFlight(draft, id);
    if (room !== undefined) startActivity(draft, id, { type, room });
    draft.flights = [...(draft.flights ?? []), { runner: id, from, since: draft.time, pursuer: null, rooms: 0, reasons: [] }];
    return;
  }

  dropFlight(draft, id);
  const { position } = draft.contestants[id] as Contestant;
  const { position: threat } = draft.contestants[from] as Contestant;
  const { active, announced } = draft.zones;
  const closed = isInAnnouncedZone(draft, position) ? active : [...active, ...announced];
  const reach = explore(draft.map, position, closed, CONFIG.encounters.getAwaySteps);
  const tiles = Array.from({ length: reach.size }, (_, i) => reach.tile(i));
  const furthest = Math.max(...tiles.map((tile) => distance(tile, threat)));
  const best = tiles.filter((tile) => distance(tile, threat) === furthest);
  const action: EncounterAction = room === undefined ? { type } : { type, room };
  startActivity(draft, id, action, best[nextInt(draft.rng, best.length)] as Position);
}

// Flights

const RUNNING: ReadonlySet<Action['type'] | undefined> = new Set(['go', 'leave', 'step', 'flee', 'slip-away']);
export const isRunning = ({ activity }: Contestant): boolean => RUNNING.has(activity?.action.type);

export const flightOf = ({ flights }: GameState, runner: ContestantId): Flight | undefined =>
  flights?.find((flight) => flight.runner === runner);

/** Whether someone has got away from somebody at this very moment, whether or not they have taken a step since. */
export const hasJustFled = (state: GameState, id: ContestantId): boolean => flightOf(state, id)?.since === state.time;

export function patchFlight(draft: DraftState, runner: ContestantId, changes: Partial<Flight>): void {
  if (!draft.flights) return;
  draft.flights = draft.flights.map((one) => (one.runner === runner ? { ...one, ...changes } : one));
}

/** Someone is not on the run any more, and has got away. */
export function dropFlight(draft: DraftState, runner: ContestantId): void {
  if (flightOf(draft, runner)) endViolence(draft, runner, 'gave-in');
  breakOffFlight(draft, runner);
}

/** The same, but what they ran from goes on, so that it is too early to say how it ended. */
export function breakOffFlight(draft: DraftState, runner: ContestantId): void {
  const left = draft.flights?.filter((one) => one.runner !== runner) ?? [];
  if (left.length > 0) draft.flights = left;
  else delete draft.flights;
}

/** Nobody is after them any more. Whoever was is free to do something else. */
export function stopChase(draft: DraftState, runner: ContestantId): void {
  const pursuer = flightOf(draft, runner)?.pursuer;
  if (pursuer == null) return;
  patchFlight(draft, runner, { pursuer: null });
  const { activity } = someone(draft, pursuer);
  if (activity?.action.type === 'chase') stayBehind(draft, pursuer);
  // While they can still see each other, it is too early to forget about it.
  forgetMeeting(draft, runner, pursuer);
}

/** Someone who is not after anyone any more is done with it for the moment. The player is free to do as they like. */
function stayBehind(draft: DraftState, id: ContestantId): void {
  if (npcOf(draft, id)) keepBusy(draft, id, { type: 'hide' }, draft.time + hoursToTicks(RULES.pauseMinutes / 60));
  else draft.contestants[id] = interrupt(someone(draft, id), draft.time).contestant;
}

/** With walls between them again, these two have yet to notice each other the next time they meet. */
export function forgetMeeting(draft: DraftState, a: ContestantId, b: ContestantId): void {
  if (someone(draft, a).location?.room === someone(draft, b).location?.room) return;
  draft.meetings = draft.meetings.filter(({ between }) => !(between.includes(a) && between.includes(b)));
}

// Doors

/** Whether the area someone is in closes so soon that there is no time for anything but getting out. */
const isClosingSoon = (state: GameState, { position }: Contestant): boolean =>
  isInAnnouncedZone(state, position) &&
  timeLeft(state) <= hoursToTicks(RULES.closingHours);

/** Until the next dawn. */
const timeLeft = ({ time }: GameState): number => startOfDay(clockAt(time).day + 1) - time;

/** Where an NPC runs to at first. They keep out of the room that the other came from, if they saw it. */
function firstDoor(draft: DraftState, id: ContestantId, from: ContestantId): Door {
  const me = someone(draft, id);
  // Companions go where whoever leads them has just run to.
  const leaderId = groupOf(draft, id)?.leader;
  const leader = leaderId !== undefined && leaderId !== id ? someone(draft, leaderId) : null;
  const isBeside = leader?.location?.place === me.location?.place && leader?.location?.room === me.location?.room;
  const behind = leader && isBeside ? doorTaken(draft, leader) : null;
  if (behind !== null) return behind;
  const theirs = someone(draft, from).location;
  const isThere = theirs?.place === me.location?.place && theirs?.room === me.location?.room;
  const cameFrom = isThere ? theirs?.cameFrom : undefined;
  const hasSeen = cameFrom !== undefined && (me.location?.cameFrom?.at ?? 0) < cameFrom.at && !isClosingSoon(draft, me);
  const wary = hasSeen ? (wayOut(draft, me, cameFrom.room) ?? wayDeeper(draft, me, cameFrom.room)) : null;
  return (wary ?? wayOut(draft, me, null) ?? wayDeeper(draft, me, null)) as Door;
}

// Going after someone

/** Someone has run from an NPC, who decides whether to go after them. `wasAttacker` is whether they began the fight. */
export function answerFlight(draft: DraftState, runner: ContestantId, id: ContestantId, wasAttacker: boolean): void {
  const me = npcOf(draft, id);
  if (!me || flightOf(draft, runner)?.pursuer !== null) return;
  const { isYes, reasons } = weighChasing(draft, me, someone(draft, runner), 0, wasAttacker);
  if (isYes) giveChase(draft, id, runner, reasons);
  else {
    record(draft, id, 'let-go', [runner], reasons);
    stayBehind(draft, id);
  }
}

/** Run after someone who is on their way to the next room, or keep doing so. For the player, one room at a time. */
export function giveChase(draft: DraftState, id: ContestantId, runner: ContestantId, reasons: Flight['reasons'] = []): void {
  if (flightOf(draft, runner)?.pursuer === null) {
    record(draft, id, 'gave-chase', [runner], reasons);
    patchFlight(draft, runner, { pursuer: id, reasons });
  }
  follow(draft, runner);
}

/**
 * Whether to go after someone, or on, after so many rooms. Those who never wanted to fight do not. For
 * anyone else it comes down to what makes people attack, and to the chances of catching them.
 */
export function weighChasing(state: GameState, me: Npc, other: Contestant, rooms: number, wasAttacker: boolean): Verdict {
  if (isClosingSoon(state, me)) return refusal(because('area-closing'));
  const attacking = weighAttacking(state, me, other);
  if (refusesToKill(me.mind) || (!wasAttacker && !attacking.isYes)) return { ...attacking, isYes: false };
  const { reluctance, hurtPercent, fearPercent, slowed, perRoom } = RULES.weigh;
  const edge = slowed * (slowdown(other) - slowdown(me));
  const fear = fromFeelings(me, [other], state.time)
    .filter(({ reason }) => reason.type === 'feeling' && reason.feeling === 'fear')
    .map(({ points, reason }): Factor => ({ points: (points * fearPercent) / 100, reason }));
  return judge([
    ...(me.isKiller ? [situation(CONFIG.killers.chase, 'out-to-kill', me.id)] : attackFactors(state, me, other)),
    ...fear,
    situation(reluctance, 'no-harm-in-it', other.id),
    situation((lossOf(me) * hurtPercent) / 100, 'badly-hurt', other.id),
    situation(edge, edge > 0 ? 'easy-to-catch' : 'hard-to-catch', other.id),
    situation(perRoom * rooms, 'long-chase', other.id),
  ]);
}

/**
 * As someone starts for the next room, whoever is after them comes into the one that they leave, with
 * any companions. Someone who runs straight back is awaited where the other is.
 */
export function follow(draft: DraftState, runner: ContestantId): void {
  const pursuer = flightOf(draft, runner)?.pursuer;
  const me = someone(draft, runner);
  const { location, activity } = me;
  if (pursuer == null || !location) return;
  if (isOnGrid(me)) return comeAfter(draft, me, pursuer, location.room);
  if (!activity) return;
  const { action, endsAt } = activity;
  const there = someone(draft, pursuer).location?.room;
  const isComingBack = 'room' in action && action.room === there;
  bring(draft, pursuer, isComingBack ? (there as number) : location.room, endsAt);
}

/** Someone after the player comes into a room, and loses patience with them if they do not get to the next one. */
export function comeAfter(draft: DraftState, player: Contestant, pursuer: ContestantId, room: number): void {
  bring(draft, pursuer, room, draft.time + RULES.stepsPerRoom * actionCost(player, { type: 'step', way: 'forward' }));
}

/** A pursuer is in this room with any companions, and busy with the chase until `endsAt`. */
function bring(draft: DraftState, pursuer: ContestantId, room: number, endsAt: number): void {
  const leader = someone(draft, pursuer);
  for (const mate of matesWith(draft, pursuer)) {
    if (keepsPace(mate, leader)) enterRoom(draft, mate.id, room);
    goAlong(draft, someone(draft, mate.id), leader, { action: { type: 'go', room }, startedAt: draft.time, endsAt });
  }
  enterRoom(draft, pursuer, room);
  keepBusy(draft, pursuer, { type: 'chase' }, endsAt);
}

export function enterRoom(draft: DraftState, id: ContestantId, room: number): void {
  const me = someone(draft, id);
  if (me.location?.room !== room) draft.contestants[id] = { ...me, location: intoRoom(draft, me, room) };
}

export function keepBusy(draft: DraftState, id: ContestantId, action: Action, endsAt: number, to?: Position): void {
  const { contestant } = interrupt(someone(draft, id), draft.time);
  draft.contestants[id] = { ...contestant, activity: { action, startedAt: draft.time, endsAt, ...(to && { to }) } };
}

// Companions, who stay in the same room of a large place as whoever leads them

/** Whether someone is in a place with many rooms. */
export const isInLargePlace = (state: GameState, contestant: Contestant): boolean => doorsFrom(state, contestant) !== null;

/** Companions right beside someone who leads them, in the same room or outdoors, who are free to go with them. */
export function matesWith(state: GameState, id: ContestantId): Contestant[] {
  if (groupOf(state, id)?.leader !== id) return [];
  const { location, position } = someone(state, id);
  return companionsOf(state, id).filter(
    (mate) =>
      mate.mind !== null &&
      isAlive(mate) &&
      !isAsleep(mate) &&
      mate.activity?.action.type !== 'eat' &&
      mate.activity?.action.type !== 'use-medicine' &&
      mate.activity?.action.type !== 'load-gun' &&
      distance(mate.position, position) === 0 &&
      mate.location?.place === location?.place &&
      mate.location?.room === location?.room &&
      !isFacingPlayer(state, mate.id) &&
      !state.flights?.some(({ runner, pursuer }) => runner === mate.id || pursuer === mate.id),
  );
}

/** Whether someone is as fast as whoever leads them, or nearly. Others arrive when they can. */
const keepsPace = (mate: Contestant, leader: Contestant): boolean =>
  100 * (slowdown(mate) - slowdown(leader)) <= CONFIG.hospital.keepPacePercent;

/** Have a companion do the same as their leader, who is done with it at `endsAt`. */
function goAlong(draft: DraftState, mate: Contestant, leader: Contestant, activity: Activity): void {
  const { action, endsAt } = activity;
  const until = keepsPace(mate, leader) ? endsAt : Math.max(endsAt, draft.time + actionCost(mate, action));
  keepBusy(draft, mate.id, action, until, activity.to);
}

/** Whoever is with someone who takes a door of a large place, in or out included, goes along. */
export function takeMatesAlong(draft: DraftState, id: ContestantId): void {
  const leader = someone(draft, id);
  const { activity } = leader;
  const door = doorTaken(draft, leader);
  if (!activity || (door === null && activity.action.type !== 'enter')) return;
  const site = siteAt(draft.sites, leader.position);
  const isEntering = activity.action.type === 'enter' && site !== null && isLarge(site.kind);
  if (!isEntering && !isInLargePlace(draft, leader)) return;
  const action = typeof door === 'number' ? goThrough(door) : activity.action.type === 'step' ? goThrough('outside') : activity.action;
  for (const mate of matesWith(draft, id)) {
    // They see to themselves in time.
    if (door !== 'outside' && isLeavingAlone(draft, mate)) continue;
    goAlong(draft, mate, leader, { ...activity, action });
  }
}

/** Whether someone's area closes so soon that they no longer wait for whoever leads them. */
export const isLeavingAlone = (state: GameState, me: Contestant): boolean =>
  me.collar === 'live' && isInAnnouncedZone(state, me.position) && timeLeft(state) <= hoursToTicks(CONFIG.npc.ownWayOutHours) * (1 + slowdown(me));

/**
 * What a companion has to do to be in the same room as whoever leads them: take a door, go in, or
 * wait for them, if they are in the same room or about to come out. Null if neither is in a large place.
 */
export function wayToLeader(state: GameState, id: ContestantId): Door | 'enter' | 'stay' | null {
  const leaderId = groupOf(state, id)?.leader;
  if (leaderId === undefined || leaderId === id) return null;
  const [me, leader] = [someone(state, id), someone(state, leaderId)];
  const isThere = isInLargePlace(state, leader);
  const door = isThere ? doorTaken(state, leader) : null;
  if (!isInLargePlace(state, me)) {
    if (!isThere || me.location !== null || distance(me.position, leader.position) > 0) return null;
    return door === 'outside' ? 'stay' : 'enter';
  }
  if (!isThere || me.location?.place !== leader.location?.place) return wayOut(state, me, null);
  const room = leader.location?.room as number;
  return room === me.location?.room ? (door ?? 'stay') : nextDoor(state, me, null, (one) => one === room);
}
