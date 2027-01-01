import { checkLoading, loadGun } from './ammunition.ts';
import { required } from './assert.ts';
import { checkBoat } from './boat.ts';
import { checkDoor, effortOf, tryDoor } from './break-in.ts';
import { hoursToTicks } from './clock.ts';
import { hungerLosses, injurySlowdown, isStarving, recoveryRate, sleepNeeded, slowdown } from './condition.ts';
import { CONFIG } from './config.ts';
import { isDirection, nextTile } from './directions.ts';
import { isOnHiddenCache } from './knowledge.ts';
import { isWalkable, siteAt, terrainAt } from './map.ts';
import { canAttackCompanion, canTalkTo, sleepersBeside, undecidedSleepers } from './companion-reach.ts';
import { canSay } from './conversation.ts';
import { encounterChoices, fightChoices } from './encounter-view.ts';
import { describePlace, placeHere } from './places.ts';
import { checkCollar } from './open-collar.ts';
import { readText } from './readings.ts';
import { isGun, isMedicine } from './items.ts';
import { inspect, scan, unsearchedOutdoors, type SearchResult } from './search.ts';
import { signsFor } from './large-loot.ts';
import { checkSoldierAction, movesBetween } from './soldiers.ts';
import { weaponChoices } from './violence.ts';
import { isOnGrid, isStepWay, justInside, playerInRoom, stepOf, thingAhead } from './walking.ts';
import type {
  Action,
  Activity,
  Contestant,
  Direction,
  DraftState,
  EncounterAction,
  GameEvent,
  GameState,
  Item,
  Location,
  Position,
  RejectionReason,
  RestEffect,
  SleepEffect,
  SleepForecast,
  StepWay,
  Ticks,
} from './types.ts';

/** Null if `direction` is not a direction. */
export const neighbour = (from: Position, direction: Direction): Position | null =>
  isDirection(direction) ? nextTile(from, direction) : null;

/** Why a contestant who is free to act cannot do this, or null if they can. */
export function checkAction(
  state: GameState,
  contestant: Contestant,
  action: Action,
): RejectionReason | null {
  const { location } = contestant;
  const inEncounter = state.encounter !== null && contestant.id === state.playerId;
  if (action?.type === 'say') {
    if (!inEncounter) return 'no-encounter';
    return canSay(state, action.line) ? null : 'not-a-choice';
  }
  if (isEncounterAction(action)) {
    if (!inEncounter) return 'no-encounter';
    return [...encounterChoices(state), ...fightChoices(state)].some((choice) => isSame(choice, action)) ? null : 'not-a-choice';
  }
  if (inEncounter && MAP_ACTIONS.has(action?.type)) return 'in-encounter';
  switch (action?.type) {
    case 'move': {
      const target = neighbour(contestant.position, action.direction);
      if (target === null) return 'invalid-action';
      if (location) return 'in-location';
      return isWalkable(terrainAt(state.map, target)) ? null : 'blocked';
    }
    case 'enter':
      if (location) return 'in-location';
      return siteAt(state.sites, contestant.position)?.kind === 'base' ? 'locked' : null;
    case 'inspect': {
      const { thing } = action;
      if (!Number.isInteger(thing)) return 'invalid-action';
      if (!location) return 'not-in-location';
      const place = describePlace(state, location.place);
      const isInReach = location.stance ? thingAhead(place, location.stance) === thing : place.things[thing]?.room === location.room;
      return isInReach ? null : 'out-of-reach';
    }
    case 'search-around':
      if (contestant.id !== state.playerId) return 'invalid-action';
      if (!location) return 'not-in-location';
      return unsearchedOutdoors(state, contestant).length > 0 ? null : 'out-of-reach';
    case 'go': {
      const { room } = action;
      if (!Number.isInteger(room)) return 'invalid-action';
      if (!location) return 'not-in-location';
      if (location.stance) return 'out-of-reach';
      const here = describePlace(state, location.place).rooms[location.room];
      return here?.doors.includes(room) ? null : 'out-of-reach';
    }
    case 'open-door':
      return checkDoor(state, contestant, action);
    case 'leave':
      if (!location) return 'not-in-location';
      return !location.stance && describePlace(state, location.place).rooms[location.room]?.canLeave ? null : 'no-way-out';
    case 'step':
      if (!isStepWay(action.way)) return 'invalid-action';
      if (!isOnGrid(contestant)) return 'not-in-location';
      return stepOf(state, contestant, action.way) === null ? 'blocked' : null;
    case 'turn':
      if (!isDirection(action.facing)) return 'invalid-action';
      return isOnGrid(contestant) ? null : 'not-in-location';
    case 'scan':
      return location ? 'in-location' : null;
    case 'rest':
      return null;
    case 'talk-to':
      if (contestant.id !== state.playerId || !Number.isInteger(action.companion)) return 'invalid-action';
      return canTalkTo(state, action.companion) ? null : 'out-of-reach';
    case 'wake-companions':
      if (contestant.id !== state.playerId) return 'invalid-action';
      return sleepersBeside(state).length > 0 ? null : 'out-of-reach';
    case 'leave-asleep':
      if (contestant.id !== state.playerId) return 'invalid-action';
      return undecidedSleepers(state).length > 0 ? null : 'out-of-reach';
    case 'open-collar':
      return checkCollar(state, contestant, action);
    case 'watch-soldiers':
    case 'attack-soldier':
      return checkSoldierAction(state, contestant, action);
    case 'leave-by-boat':
      return checkBoat(state, contestant, action);
    case 'attack-companion':
      if (contestant.id !== state.playerId || !Number.isInteger(action.companion)) return 'invalid-action';
      if (action.weapon !== undefined && !weaponChoices(contestant).includes(action.weapon)) return 'not-a-choice';
      return canAttackCompanion(state, action.companion) ? null : 'out-of-reach';
    case 'drop-goal': {
      if (contestant.id !== state.playerId || !Number.isInteger(action.goalId)) return 'invalid-action';
      return state.goals[action.goalId]?.ending === null ? null : 'out-of-reach';
    }
    case 'eat':
      return contestant.items.some(isFood) ? null : 'no-food';
    case 'use-medicine':
      if (!isMedicine(action.medicine)) return 'invalid-action';
      if (!contestant.items.some(({ type }) => type === action.medicine)) return 'no-medicine';
      return contestant.health < contestant.maxHealth ? null : 'full-health';
    case 'load-gun':
      return isGun(action.gun) ? checkLoading(contestant.items, action.gun) : 'invalid-action';
    case 'sleep': {
      const { hours } = action;
      const valid = Number.isInteger(hours) && hours >= 1 && hours <= CONFIG.actions.maxSleepHours;
      return valid ? null : 'invalid-action';
    }
    default:
      return 'invalid-action';
  }
}

const MAP_ACTIONS: ReadonlySet<unknown> = new Set<Action['type']>([
  'move', 'enter', 'inspect', 'search-around', 'go', 'open-door', 'leave', 'step', 'turn', 'scan', 'rest', 'eat', 'use-medicine', 'load-gun', 'sleep', 'talk-to', 'wake-companions', 'leave-asleep', 'attack-companion', 'open-collar', 'watch-soldiers', 'attack-soldier', 'leave-by-boat', 'drop-goal',
]);
const ENCOUNTER_ACTIONS: Readonly<Record<EncounterAction['type'], true>> = {
  watch: true,
  hide: true,
  'slip-away': true,
  'sneak-past': true,
  approach: true,
  flee: true,
  chase: true,
  'let-go': true,
  talk: true,
  'ask-name': true,
  'ask-seen': true,
  'give-food': true,
  'ask-food': true,
  'demand-food': true,
  'demand-weapon': true,
  'fire-round': true,
  'back-down': true,
  'walk-away': true,
  'hand-over': true,
  'have-nothing': true,
  refuse: true,
  'call-bluff': true,
  analyse: true,
  attack: true,
  'use-weapon': true,
  'accept-truce': true,
  protect: true,
  'hold-back': true,
  take: true,
};

/** An action that only makes sense towards someone. The value may come from anywhere. */
export const isEncounterAction = (action: Action): action is EncounterAction =>
  typeof action?.type === 'string' && Object.hasOwn(ENCOUNTER_ACTIONS, action.type);

/** Actions only hold simple values. */
function isSame(a: Action, b: Action): boolean {
  const [mine, theirs] = [Object.entries(a), new Map(Object.entries(b))];
  return mine.length === theirs.size && mine.every(([key, value]) => theirs.get(key) === value);
}

const isFood = (item: Item): boolean => item.kind === 'food';

/** How long an action takes this contestant. Being tired does not make sleep take longer. */
export function actionCost(contestant: Contestant, action: Action): Ticks {
  const extra = action.type === 'sleep' ? injurySlowdown(contestant) : slowdown(contestant);
  const cost = baseCost(action);
  return cost + Math.round(cost * extra);
}

/** The longest an action can take anyone, however hurt and tired. */
export function slowestCost(action: Action): Ticks {
  return 2 * baseCost(action);
}

export function baseCost(action: Action): Ticks {
  const { walkTilesPerHour, scanHours, restHours, eatHours, wakeMinutes } = CONFIG.actions;
  const { moveMinutes, stepSeconds, inspectMinutes } = CONFIG.locations;
  const { watchMinutes, hideMinutes, getAwaySteps } = CONFIG.encounters;
  switch (action.type) {
    case 'enter':
    case 'go':
    case 'leave':
      return hoursToTicks(moveMinutes / 60);
    case 'step':
    case 'attack-soldier':
      return hoursToTicks(stepSeconds / 3600);
    case 'inspect':
    case 'search-around':
      return hoursToTicks(inspectMinutes / 60);
    case 'open-door':
      return hoursToTicks(effortOf(action).minutes / 60);
    case 'move':
      return hoursToTicks(1) / walkTilesPerHour;
    case 'scan':
      return hoursToTicks(scanHours);
    case 'rest':
      return hoursToTicks(restHours);
    case 'eat':
      return hoursToTicks(eatHours);
    case 'use-medicine':
      return hoursToTicks(CONFIG.medicine[action.medicine].minutes / 60);
    case 'load-gun':
      return hoursToTicks(CONFIG.fighting.loadMinutes / 60);
    case 'wake-companions':
      return hoursToTicks(wakeMinutes / 60);
    case 'open-collar':
      return hoursToTicks(CONFIG.collar.minutesPerTry / 60);
    case 'watch-soldiers':
      return hoursToTicks(CONFIG.harbour.watchMinutes / 60);
    case 'leave-by-boat':
      return hoursToTicks(CONFIG.harbour.boat.minutes / 60);
    case 'sleep':
      return hoursToTicks(action.hours);
    case 'watch':
      return hoursToTicks(watchMinutes / 60);
    case 'hide':
      return hoursToTicks(hideMinutes / 60);
    case 'chase':
      return hoursToTicks(moveMinutes / 60);
    case 'sneak-past':
      return (getAwaySteps * hoursToTicks(1)) / walkTilesPerHour;
    case 'slip-away':
    case 'flee':
      if (typeof action.room === 'number') return hoursToTicks(moveMinutes / 60);
      return (getAwaySteps * hoursToTicks(1)) / walkTilesPerHour;
    default:
      // Words take no time worth counting.
      return 0;
  }
}

/** Apply the effects of a finished activity to the draft. */
export function completeAction(
  draft: DraftState,
  contestant: Contestant,
  { action, startedAt, endsAt, to: awayTo }: Activity,
): GameEvent[] {
  const { id: contestantId } = contestant;
  const update = (changes: Partial<Contestant>) => {
    draft.contestants[contestantId] = { ...contestant, ...changes };
  };
  const fatigue = contestant.fatigue + (endsAt - startedAt);

  switch (action.type) {
    case 'move': {
      const from = contestant.position;
      const to = neighbour(from, action.direction) ?? from;
      update({ position: to, fatigue });
      if (contestantId === draft.playerId) draft.heading = { direction: action.direction, time: draft.time };
      return [movedEvent(draft, contestant, to)];
    }
    case 'enter': {
      const place = describePlace(draft, placeHere(draft, contestant));
      const isLarge = place.building !== undefined;
      const inFirstRoom = { place: place.id, room: 0, ...(isLarge && { signs: signsFor(draft, contestantId, place) }) };
      update({ location: isLarge && contestant.mind === null ? playerInRoom(draft, place, 0) : inFirstRoom, fatigue });
      return [{ type: 'entered', contestantId, place: place.id, placeKind: place.kind }];
    }
    case 'go': {
      const { room } = action;
      update({ location: intoRoom(draft, contestant, room), fatigue });
      return [{ type: 'changed-room', contestantId, room }];
    }
    case 'leave':
      update({ location: null, fatigue });
      return [{ type: 'left', contestantId }];
    case 'step': {
      const location = afterStep(draft, contestant, action.way);
      update({ location, fatigue });
      if (location === null) return [{ type: 'left', contestantId }];
      const { room } = location;
      return room === contestant.location?.room ? [] : [{ type: 'changed-room', contestantId, room }];
    }
    case 'inspect': {
      const { thing } = action;
      const place = contestant.location?.place;
      const thingKind = place && describePlace(draft, place).things[thing]?.kind;
      if (!place || !thingKind) return [];
      const result = inspect(draft, { ...contestant, fatigue }, place, thing);
      update({ ...learnFrom(contestant, result), fatigue });
      const reading = contestantId === draft.playerId ? readText(draft, place, thing) : null;
      return [{ type: 'inspected', contestantId, thing, thingKind, ...result, ...(reading && { reading }) }];
    }
    case 'open-door': {
      const { items, strain, event } = tryDoor(draft, contestant, action);
      update({ items, fatigue: fatigue + strain });
      return [event];
    }
    case 'scan': {
      const discovered = scan(draft, { ...contestant, fatigue });
      update({ discovered: [...contestant.discovered, ...discovered], fatigue });
      return [{ type: 'scanned', contestantId, discovered }];
    }
    case 'rest': {
      const effect = restEffect(contestant, endsAt);
      update({ health: contestant.health + effect.healed });
      return [{ type: 'rested', contestantId, ...effect }];
    }
    case 'eat': {
      const { items, nourishedUntil } = contestant;
      const index = items.findIndex(isFood);
      const food = items[index];
      if (!food) return [];
      const { hoursPerFood, fullHours } = CONFIG.hunger;
      const fed = Math.max(endsAt, nourishedUntil) + hoursToTicks(hoursPerFood);
      update({
        items: items.filter((_, i) => i !== index),
        nourishedUntil: Math.min(fed, endsAt + hoursToTicks(fullHours)),
        fatigue,
      });
      return [{ type: 'ate', contestantId, food }];
    }
    case 'use-medicine': {
      const { medicine } = action;
      const { items, health, maxHealth } = contestant;
      const index = items.findIndex(({ type }) => type === medicine);
      if (index < 0) return [];
      const healed = Math.min(CONFIG.medicine[medicine].healing, maxHealth - health);
      update({ items: items.filter((_, i) => i !== index), health: health + healed, fatigue });
      return [{ type: 'used-medicine', contestantId, medicine, healed }];
    }
    case 'open-collar':
    case 'leave-by-boat':
      update({ fatigue });
      return [];
    case 'watch-soldiers':
      update({ fatigue });
      return [{ type: 'watched-soldiers', contestantId, moves: movesBetween(draft, startedAt, endsAt) }];
    case 'load-gun': {
      const { gun } = action;
      const loaded = loadGun(contestant.items, gun);
      if (!loaded) return [];
      const { items, rounds, shots } = loaded;
      update({ items, fatigue });
      return [{ type: 'loaded-gun', contestantId, gun, rounds, shots }];
    }
    case 'sleep': {
      const effect = sleepEffect(contestant, { hours: action.hours, startedAt, endsAt }, endsAt);
      const fatigue = Math.max(0, contestant.fatigue - sleepRecovery(contestant, action.hours));
      update({ fatigue, health: contestant.health + effect.healed });
      return [{ type: 'slept', contestantId, ...effect }];
    }
    case 'sneak-past':
    case 'slip-away':
    case 'flee': {
      const room = action.type === 'sneak-past' ? undefined : action.room;
      if (typeof room === 'number') {
        update({ location: intoRoom(draft, contestant, room), fatigue });
        return [{ type: 'changed-room', contestantId, room }];
      }
      const from = contestant.position;
      const to = awayTo ?? from;
      update({ position: to, location: null, fatigue });
      return to === from ? [] : [movedEvent(draft, contestant, to)];
    }
    default:
      update({ fatigue });
      return [];
  }
}

function movedEvent(state: GameState, contestant: Contestant, to: Position): GameEvent {
  const { id: contestantId, position: from } = contestant;
  const isHinted = contestantId === state.playerId && isOnHiddenCache(state, { ...contestant, position: to });
  return { type: 'moved', contestantId, from, to, ...(isHinted && { onHiddenCache: true }) };
}

/** Where someone is after going through a door. */
export function intoRoom(state: GameState, { location }: Contestant, room: number): Contestant['location'] {
  if (!location) return null;
  const { place: id, room: from, stance, signs } = location;
  if (room === from) return location;
  const place = describePlace(state, id);
  return {
    place: id,
    room,
    ...(place.building && { cameFrom: { room: from, at: state.time } }),
    ...(stance && { stance: justInside(place, room, from) }),
    ...(signs && { signs }),
  };
}

/** Where the player is after a step, or null for outside. */
function afterStep(state: GameState, player: Contestant, way: StepWay): Location | null {
  const location = required(player.location, `Contestant ${player.id} takes a step in no place`);
  const to = required(stepOf(state, player, way), `Contestant ${player.id} walks into something`);
  if (to === 'outside') return null;
  const { building } = describePlace(state, location.place);
  const room = building ? building.roomNumberAt(to) : location.room;
  return { ...(intoRoom(state, player, room) as Location), stance: to };
}

/** What a rest that ends at `endsAt` does. */
function restEffect(contestant: Contestant, endsAt: Ticks): RestEffect {
  const { health, maxHealth } = contestant;
  if (isStarving(contestant, endsAt)) return { healed: 0, blockedBy: 'starving' };
  const healed = Math.min(CONFIG.rest.healing * recoveryRate(contestant), maxHealth - health);
  return { healed, blockedBy: healed > 0 ? null : 'full-health' };
}

/** What a rest would do for a contestant who starts one now, if nothing else happens to them. */
export const previewRest = (contestant: Contestant, now: Ticks): RestEffect =>
  restEffect(contestant, now + actionCost(contestant, { type: 'rest' }));

interface Sleep {
  hours: number;
  startedAt: Ticks;
  endsAt: Ticks;
}

/**
 * What a sleep has done for someone who wakes at `now`, with their health as it is by then. It is only
 * added when they wake, after what hunger has cost them, so it never saves anyone from starving to
 * death in their sleep. Nor does it make up for what they lose to hunger once it has stopped healing.
 */
function sleepEffect(contestant: Contestant, { hours, startedAt, endsAt }: Sleep, now: Ticks): SleepEffect {
  const { health, maxHealth, nourishedUntil } = contestant;
  const { healingHours } = CONFIG.sleep;
  const healing = CONFIG.sleep.healing * recoveryRate(contestant);
  const fedFor = Math.max(0, Math.min(now, nourishedUntil) - startedAt);
  const gained = Math.floor((healing * hours * fedFor) / (healingHours * (endsAt - startedAt)));
  const missing = maxHealth - (health + hungerLosses(contestant, startedAt, now));
  const healed = Math.max(0, Math.min(gained, missing));
  const endsStarving = isStarving(contestant, now);
  if (healed > 0) return { healed, blockedBy: null, endsStarving };
  if (fedFor > 0 && missing <= 0) return { healed, blockedBy: 'full-health', endsStarving };
  return { healed, blockedBy: endsStarving ? 'starving' : 'too-short', endsStarving };
}

/**
 * What a sleep would do for a contestant who starts one now, if nothing else happens to them. It heals
 * nothing if they would starve to death before they wake.
 */
export function previewSleep(contestant: Contestant, now: Ticks, hours: number): SleepForecast {
  const endsAt = now + actionCost(contestant, { type: 'sleep', hours });
  const health = contestant.health - hungerLosses(contestant, now, endsAt);
  if (health <= 0) return { healed: 0, blockedBy: 'starving', endsStarving: true, diesOfHunger: true };
  return { ...sleepEffect({ ...contestant, health }, { hours, startedAt: now, endsAt }, endsAt), diesOfHunger: false };
}

/** Pocket what a search turned up, and remember it. */
function learnFrom(
  { items, discovered, mind }: Contestant,
  { found, pickedClean, ...result }: SearchResult,
): Partial<Contestant> {
  return {
    items: [...items, ...found],
    discovered: [...discovered, ...result.discovered],
    mind: mind && { ...mind, searched: { found, pickedClean } },
  };
}

const sleepRecovery = (contestant: Contestant, hours: number): Ticks =>
  hoursToTicks(hours) * CONFIG.sleep.recoveryPerHour * recoveryRate(contestant);

/** The contestant asleep where they stand. From here on it is a sleep like any other. */
export function collapse(contestant: Contestant, now: Ticks): Contestant {
  const action: Action = { type: 'sleep', hours: sleepNeeded(contestant, CONFIG.sleep.collapseHours) };
  const endsAt = now + actionCost(contestant, action);
  return { ...contestant, activity: { action, startedAt: now, endsAt } };
}

/**
 * The contestant as they are if woken now, rested and healed by the share of the sleep they got. What
 * hunger costs them at this moment must have been taken off already. The alarm keeps even the
 * most exhausted going for a while, so that they have a chance to get away. No effect if they were awake.
 */
export function wake(sleeper: Contestant, now: Ticks): { contestant: Contestant; effect: SleepEffect | null } {
  const { activity, fatigue, health } = sleeper;
  if (activity?.action.type !== 'sleep') return { contestant: sleeper, effect: null };
  const { action, startedAt, endsAt } = activity;
  const recovered = Math.floor(
    (sleepRecovery(sleeper, action.hours) * (now - startedAt)) / (endsAt - startedAt),
  );
  const { exhaustedAfterHours, wokenGraceHours } = CONFIG.sleep;
  const most = hoursToTicks(exhaustedAfterHours - wokenGraceHours);
  const effect = sleepEffect(sleeper, { hours: action.hours, startedAt, endsAt }, now);
  const contestant = {
    ...sleeper,
    activity: null,
    fatigue: Math.min(most, Math.max(0, fatigue - recovered)),
    health: health + effect.healed,
  };
  return { contestant, effect };
}

/**
 * The contestant as they are if someone cuts short what they are doing. A rest or sleep has
 * healed them for as long as it lasted, but anything else unfinished comes to nothing.
 */
export function interrupt(
  contestant: Contestant,
  now: Ticks,
): { contestant: Contestant; healed: number; blockedBy?: NonNullable<SleepEffect['blockedBy']> } {
  const { activity, mind } = contestant;
  if (!activity) return { contestant, healed: 0 };
  // Someone who was walking is no longer where their route thinks they are.
  const freed = { ...contestant, activity: null, mind: mind && { ...mind, route: '' } };
  const { action, startedAt, endsAt } = activity;
  if (action.type === 'sleep') {
    const { contestant: woken, effect } = wake(contestant, now);
    return { contestant: { ...woken, mind: freed.mind }, healed: effect?.healed ?? 0, ...(effect?.blockedBy && { blockedBy: effect.blockedBy }) };
  }
  if (action.type !== 'rest') {
    return { contestant: { ...freed, fatigue: freed.fatigue + (now - startedAt) }, healed: 0 };
  }
  const rest = restEffect(contestant, now);
  const healed = Math.floor((rest.healed * (now - startedAt)) / (endsAt - startedAt));
  const blockedBy = healed > 0 ? null : (rest.blockedBy ?? 'too-short');
  return { contestant: { ...freed, health: freed.health + healed }, healed, ...(blockedBy && { blockedBy }) };
}
