import { actionCost } from './actions.ts';
import { temperamentOf, type Character } from './character.ts';
import { clockAt, hoursToTicks, startOfDay } from './clock.ts';
import { isExhausted, isStarving, slowdown } from './condition.ts';
import { CONFIG } from './config.ts';
import { nearbyContestants } from './contacts.ts';
import { feelingToward, isFondOf } from './feelings.ts';
import { THINGS } from './furniture.ts';
import { companionsInSight, groupOf } from './groups.ts';
import { distance, quadrantAt, siteAt, terrainAt } from './map.ts';
import { directionOf, explore, nearest, type Reach } from './paths.ts';
import { isOpenGround, visibleScene } from './places.ts';
import { between, nextInt, type Rng } from './rng.ts';
import { visibleSites } from './knowledge.ts';
import { isBelievedAlive } from './social.ts';
import type {
  Action,
  Activity,
  Clash,
  Contestant,
  ContestantId,
  GameState,
  IslandMap,
  Mind,
  Position,
  Scene,
  Ticks,
  VisibleSite,
  Zones,
} from './types.ts';

/** What can be seen of someone else: that they are there, and what they are doing. */
interface Sighting {
  id: ContestantId;
  position: Position;
  activity: Activity | null;
}

/** People who travel together tell each other whether they have food. */
interface Companion extends Sighting {
  hasFood: boolean;
}

/**
 * Everything an NPC may base a decision on. Decisions are given this instead of the game state, so
 * that they cannot use hidden sites or people out of sight. The map itself is known to all.
 */
export interface View {
  me: Contestant;
  time: Ticks;
  map: IslandMap;
  zones: Zones;
  sites: readonly VisibleSite[];
  nearby: readonly Sighting[];
  /** Those they travel with, as long as they are in sight, and whom of them they follow. */
  companions: readonly Companion[];
  leader: ContestantId | null;
  /** The room or spot they are searching, if they are in one. */
  scene: Scene | null;
}

export interface Decision {
  action: Action;
  mind: Mind;
}

const sightingOf = ({ id, position, activity }: Contestant): Sighting => ({ id, position, activity });

export function viewOf(state: GameState, id: ContestantId): View {
  return {
    me: state.contestants[id] as Contestant,
    time: state.time,
    map: state.map,
    zones: state.zones,
    sites: visibleSites(state, id),
    nearby: nearbyContestants(state, id).map(sightingOf),
    companions: companionsInSight(state, id).map((companion) => ({
      ...sightingOf(companion),
      hasFood: companion.items.some(({ kind }) => kind === 'food'),
    })),
    leader: groupOf(state, id)?.leader ?? null,
    scene: visibleScene(state, id),
  };
}

export function createMind(character: Character): Mind {
  return {
    ...character,
    memories: [],
    plan: null,
    weighed: {},
    clash: null,
    keptAwayFor: null,
    askedAt: null,
    newsDay: 1,
    looked: [],
    route: '',
    announcement: { isMissed: false, until: 0 },
    lingerUntil: null,
    hasScattered: false,
    searched: null,
    finishedRooms: [],
    foraged: [],
    finishedSites: [],
    companionSeenAt: null,
    outOfSightSince: null,
  };
}

const isIn = (zones: readonly Position[], position: Position): boolean => {
  const { x, y } = quadrantAt(position);
  return zones.some((zone) => zone.x === x && zone.y === y);
};

const REST: Action = { type: 'rest' };
const LEAVE: Action = { type: 'leave' };
const EVERYWHERE = CONFIG.map.quadrants ** 2 * CONFIG.map.quadrantTiles ** 2;

/** Choose what an NPC who is free to act does next. Draws on `rng`; changes nothing else. */
export function decide(view: View, current: Mind, rng: Rng): Decision {
  const { me, time, map, zones, sites, nearby, companions, scene } = view;
  const temperament = temperamentOf(current.traits);
  const temper = CONFIG.npc.temperaments[temperament];
  const mind: Mind = { ...learn(view, current) };

  const act = (action: Action): Decision => ({ action, mind });
  /**
   * Take the next step of the route, or null if there is none or it has become deadly. That means
   * going outside first, if need be.
   */
  const walk = (): Decision | null => {
    const direction = directionOf(mind.route.charAt(0));
    if (!direction) return null;
    const next = step(me.position, mind.route.charAt(0));
    const arrival = time + actionCost(me, { type: 'move', direction });
    const deadly = arrival >= nextDawn ? announced : zones.active;
    if (me.collar === 'live' && isIn(deadly, next)) {
      mind.route = '';
      return null;
    }
    if (scene) return act(LEAVE);
    mind.route = mind.route.slice(1);
    return act({ type: 'move', direction });
  };
  const walkTo = (reach: Reach, index: number): Decision | null => {
    if (index < 0) return null;
    mind.route = reach.routeTo(index);
    return walk();
  };

  const nextDawn = startOfDay(clockAt(time).day + 1);
  const hoursLeft = (nextDawn - time) / hoursToTicks(1);
  if (mind.announcement.until <= time) {
    // Anyone would notice that their own area was named, but the rest can pass them by.
    const isMissed = !isIn(zones.announced, me.position) && nextInt(rng, 100) < temper.missesPercent;
    mind.announcement = { isMissed, until: nextDawn };
  }
  // Companions tell each other.
  if (companions.length > 0) mind.announcement = { ...mind.announcement, isMissed: false };
  const announced = mind.announcement.isMissed ? [] : zones.announced;
  const isClosing = (position: Position) => isIn(announced, position);
  const mustLeave = me.collar === 'live' && isClosing(me.position);
  /** Places worth going to: not about to close, and not through a zone that is or will be. */
  const lookAround = (maxSteps: number, from = me.position): Reach =>
    explore(map, from, [...zones.active, ...(mustLeave ? [] : announced)], maxSteps);

  const leader = companions.find(({ id }) => id === view.leader);
  const { goal } = mind;
  const forageRange = CONFIG.social.forageRange;
  /** Whom they want to find, and have not. */
  const sought =
    goal.kind === 'protect' &&
    goal.target !== null &&
    isBelievedAlive(mind, goal.target) &&
    !companions.some(({ id }) => id === goal.target)
      ? goal.target
      : null;
  const foodWanted = temper.foodWanted + CONFIG.social.goals[goal.kind].foodWanted;
  const isTiredAtNight = clockAt(time).isNight && awakeHours(me) >= temper.sleepyAfterHours;

  // Needs that will not wait.
  const food = me.items.filter(({ kind }) => kind === 'food').length;
  const hoursFed = (me.nourishedUntil - time) / hoursToTicks(1);
  if (food > 0 && hoursFed <= CONFIG.npc.eatWhenHoursLeft) return act({ type: 'eat' });

  const pace = 1 + slowdown(me);
  const margin = (companions.length > 0 ? CONFIG.npc.groupLeaveHours : temper.leaveHours) * pace;
  const leave = (): Decision | null => {
    if (mind.route !== '' && !isClosing(endOf(me.position, mind.route))) {
      const onTheWay = walk();
      if (onTheWay) return onTheWay;
    }
    const reach = explore(map, me.position, zones.active, EVERYWHERE);
    return walkTo(reach, nearest(reach, (tile) => !isClosing(tile)));
  };
  const isUrgent = mustLeave && hoursLeft <= margin;
  // Companions leave together, unless it gets late.
  const isLed = leader !== undefined && hoursLeft > CONFIG.npc.ownWayOutHours * pace;
  if (isUrgent && !isLed) {
    const out = leave();
    if (out) return out;
  }

  if (mind.plan?.type === 'stole-food' && companions.every(isAsleep)) {
    const reach = lookAround(CONFIG.npc.foodSteps);
    const victim = companions.filter(({ hasFood }) => hasFood);
    const isAtThem = (tile: Position) => victim.some(({ position }) => distance(position, tile) === 0);
    const there = walkTo(reach, nearest(reach, isAtThem));
    if (there) return there;
  }

  // Sleep, unless the area would close before waking.
  // Someone who means to slip away waits for the others to fall asleep first.
  const isWaiting = mind.plan !== null && companions.length > 0;
  const isSleepy = isTiredAtNight && !isWaiting;
  if (isSleepy || awakeHours(me) >= CONFIG.npc.sleepAnywayAfterHours || isExhausted(me)) {
    const { minHours, maxHours } = CONFIG.npc.sleep;
    const needed = Math.ceil(awakeHours(me) / CONFIG.sleep.recoveryPerHour);
    const hours = Math.min(maxHours, Math.max(minHours, needed));
    const asleep = actionCost(me, { type: 'sleep', hours }) / hoursToTicks(1);
    if (mustLeave && hoursLeft - asleep <= margin) {
      const out = leave();
      if (out) return out;
    }
    mind.route = '';
    return act({ type: 'sleep', hours });
  }

  // Wait outside the base for someone who may still be inside.
  if (mind.lingerUntil === null) {
    const isExpecting = me.ties.some((tie) => isFondOf(mind, tie.with, time));
    const extra = sought === null ? 0 : CONFIG.social.protectLingerHours;
    mind.lingerUntil = time + (isExpecting ? hoursToTicks(temper.lingerHours + extra) : 0);
  }
  if (time < mind.lingerUntil && companions.length === 0) return act(REST);

  if (leader) {
    const together = followLeader(leader);
    if (together) return together;
  } else if (companions.some(isAsleep)) {
    return workHere() ?? act(REST);
  } else if (companions.some(({ position }) => distance(position, me.position) > forageRange)) {
    // Give those who fell behind time to catch up.
    return workHere() ?? lookAbout();
  }

  if (companions.length === 0 && mind.companionSeenAt) {
    const { companionSeenAt, outOfSightSince } = mind;
    const waited = (time - (outOfSightSince ?? time)) / hoursToTicks(1);
    // The leader stays where they are, or they would all walk past each other.
    const isGivingUp = waited >= CONFIG.npc.waitForCompanionHours;
    if (view.leader === me.id && !isGivingUp) return act(REST);
    const reach = lookAround(CONFIG.npc.lookForCompanionSteps);
    const back = nearest(reach, (tile) => distance(tile, companionSeenAt) === 0);
    if (!isGivingUp && back !== 0) return walkTo(reach, back) ?? act(REST);
    mind.companionSeenAt = null;
    mind.route = '';
  }

  const onward = walk();
  if (onward) return onward;

  if (!mind.hasScattered) {
    mind.hasScattered = true;
    const away = wander(CONFIG.npc.scatterSteps);
    if (away) return away;
  }

  const { unwelcomeBelow, unwelcomeFromFear } = CONFIG.npc;
  const unwelcome = nearby.filter(({ id }) => {
    // Someone with a score to settle is not the one to give way.
    if (goal.kind === 'score' && goal.target === id) return false;
    const { affection, fear } = feelingToward(mind, id, time);
    const isStranger = !me.ties.some((tie) => tie.with === id);
    const keepsAway = temper.avoidsStrangers || goal.kind === 'refuse' || goal.kind === 'home';
    return affection <= unwelcomeBelow || fear >= unwelcomeFromFear || (isStranger && keepsAway);
  });
  if (unwelcome.length > 0) {
    const reach = lookAround(CONFIG.npc.avoidSteps);
    const away = randomIndex(
      reach,
      (tile) =>
        !isClosing(tile) &&
        unwelcome.every(({ position }) => distance(tile, position) > CONFIG.contact.endDistance),
    );
    const apart = walkTo(reach, away);
    if (apart) return apart;
  }

  const isHurt = me.health * 100 < me.maxHealth * CONFIG.npc.restBelowHealthPercent;
  if (isHurt && food > 0 && !isStarving(me, time)) return act(REST);

  // A leader looks for food for as long as anyone in the group has none.
  const isGroupShort = view.leader === me.id && companions.some(({ hasFood }) => !hasFood);
  if (food < foodWanted || isGroupShort) {
    const here = workHere();
    if (here) return here;
    const reach = lookAround(CONFIG.npc.foodSteps);
    const wanted = nearest(reach, (tile) => !isClosing(tile) && hasWork(tile));
    const there = walkTo(reach, wanted);
    if (there) return there;
    // Fields have less to offer, but are better than nothing.
    const isOpenField = terrainAt(map, me.position) === 'field' && !siteAt(sites, me.position);
    if (!scene && isOpenField && !isPickedOver(me.position)) return goSearching();
  }

  // Nothing pressing, so there is time for what they are here for.
  if (goal.kind === 'refuse') return hide();
  if (sought !== null) {
    const search = lookElsewhere();
    if (search) return search;
  }
  const mood = nextInt(rng, 100);
  if (mood < temper.wanderPercent) {
    const goal = wander(CONFIG.npc.wanderSteps);
    if (goal) return goal;
  }
  if (mood % 2 !== 0) return act(REST);
  return lookAbout();

  /**
   * Set off for a random place, about as likely in any direction as there is land that way. Those
   * who want off the island prefer the coast, and those who want answers the edge of the base.
   */
  function wander({ min, max }: { min: number; max: number }): Decision | null {
    const reach = lookAround(max);
    const base = sites.find(({ kind }) => kind === 'base');
    const isFar = (tile: Position, steps: number) => steps >= min && !isClosing(tile);
    const isOfInterest = (tile: Position) =>
      (goal.kind === 'escape' && terrainAt(map, tile) === 'beach') ||
      (goal.kind === 'truth' &&
        base !== undefined &&
        distance(tile, base.position) <= CONFIG.npc.nearBaseTiles);
    const wanted = randomIndex(reach, (tile, steps) => isFar(tile, steps) && isOfInterest(tile));
    return walkTo(reach, wanted >= 0 ? wanted : randomIndex(reach, isFar));
  }

  /** Go and look for someone in an area not tried yet, and start over when there is none. */
  function lookElsewhere(): Decision | null {
    const reach = lookAround(CONFIG.npc.wanderSteps.max);
    const isNew = (tile: Position) => !isClosing(tile) && !isIn(mind.looked, tile);
    const index = randomIndex(reach, isNew);
    if (index < 0) mind.looked = [];
    return walkTo(reach, index);
  }

  /** Stay out of sight, in a building if there is one in reach, or else among trees. */
  function hide(): Decision {
    const lot = (tile: Position) => siteAt(sites, tile)?.kind === 'lot';
    const forest = (tile: Position) => terrainAt(map, tile) === 'forest';
    if (scene && (lot(me.position) || forest(me.position))) return act(REST);
    const reach = lookAround(CONFIG.npc.foodSteps);
    for (const isCover of [lot, forest]) {
      const index = nearest(reach, (tile) => !isClosing(tile) && isCover(tile));
      if (index === 0) return act({ type: 'enter' });
      const there = walkTo(reach, index);
      if (there) return there;
    }
    return act(REST);
  }

  /** Whether there may be something to find on a tile, as far as this NPC knows. */
  function hasWork(tile: Position): boolean {
    const site = siteAt(sites, tile);
    if (site) return site.kind !== 'base' && !mind.finishedSites.includes(site.id);
    // They only bother with fields once they are already searching one.
    const isHere = scene !== null && distance(tile, me.position) === 0;
    const terrain = terrainAt(map, tile);
    return (terrain === 'forest' || (terrain === 'field' && isHere)) && !isPickedOver(tile);
  }

  function isPickedOver(tile: Position): boolean {
    return mind.foraged.some(({ position, range }) => distance(position, tile) <= range);
  }

  function workHere(): Decision | null {
    if (!hasWork(me.position)) return null;
    return scene ? searchOn(scene) : goSearching();
  }

  function goSearching(): Decision {
    mind.finishedRooms = [];
    return act({ type: 'enter' });
  }

  /** Go through what nobody has opened, room by room. Null once there is nothing left to try. */
  function searchOn({ place, room, doors, things }: Scene): Decision | null {
    const site = siteAt(sites, me.position);
    // They came here for wild food, and have just noticed that there is more to it.
    if (site && isOpenGround(place)) return act(LEAVE);

    const promising = things.filter(({ kind, isOpened }) => !isOpened && THINGS[kind].suits.length > 0);
    const pick = promising[promising.length > 0 ? nextInt(rng, promising.length) : 0];
    if (pick) return act({ type: 'inspect', thing: pick.id });

    mind.finishedRooms = [...mind.finishedRooms, room];
    const onward = doors.find((door) => !mind.finishedRooms.includes(door));
    // The first room leads to all the others, so go back there before giving up.
    const next = onward ?? (room === 0 ? undefined : 0);
    if (next !== undefined) return act({ type: 'go', room: next });
    if (site) mind.finishedSites = [...mind.finishedSites, site.id];
    else mind.foraged = remember(mind, me.position, CONFIG.forage.spotRange);
    return null;
  }

  /** Search on their own for a while, not far from the leader and out of the others' way. */
  function forageNear(leader: Position): Decision | null {
    const isFree = (tile: Position) =>
      companions.every(({ position }) => distance(tile, position) > CONFIG.forage.spotRange);
    if (scene || (hasWork(me.position) && isFree(me.position))) {
      const here = workHere();
      if (here) return here;
    }
    // Only where they can walk back from, and not just as the crow flies.
    const around = lookAround(forageRange, leader);
    const isInRange = (tile: Position) => nearest(around, (at) => distance(at, tile) === 0) >= 0;
    if (!isInRange(me.position)) return null;
    const reach = lookAround(CONFIG.npc.foodSteps);
    const isGood = (tile: Position) =>
      !isClosing(tile) && hasWork(tile) && isFree(tile) && isInRange(tile);
    return walkTo(reach, nearest(reach, isGood));
  }

  /** Stay close to the leader, doing much the same as they do. */
  function followLeader({ position, activity, hasFood }: Companion): Decision | null {
    mind.route = '';
    const doing = activity?.action;
    // Someone hungry with nothing left stays close to whoever may share with them.
    const isBegging = food === 0 && hoursFed <= CONFIG.npc.eatWhenHoursLeft && hasFood;
    if (food < foodWanted && !isBegging && !isUrgent && doing?.type !== 'sleep') {
      const apart = forageNear(position);
      if (apart) return apart;
    }
    if (distance(position, me.position) > 1) {
      const reach = lookAround(CONFIG.npc.lookForCompanionSteps);
      const there = walkTo(reach, nearest(reach, (tile) => distance(tile, position) === 0));
      // If there is no way for now, such as through an area that is closing, wait for them here.
      return there ?? (isUrgent ? leave() : null) ?? workHere() ?? act(REST);
    }
    if (doing?.type === 'move') {
      const { day } = clockAt(time);
      if (mind.weighed.clash !== day) mind.clash ??= objection();
      // Head for where they are going, by way of where they are now.
      const letter = doing.direction.charAt(0);
      const same = distance(position, me.position) === 0;
      mind.route = same ? letter : letterTowards(me.position, position);
      return walk();
    }
    if (doing?.type === 'sleep' && !isWaiting && awakeHours(me) >= CONFIG.npc.sleepAlongAfterHours) {
      const left = ((activity?.endsAt ?? time) - time) / hoursToTicks(pace);
      const hours = Math.min(CONFIG.actions.maxSleepHours, Math.max(1, Math.ceil(left)));
      const asleep = actionCost(me, { type: 'sleep', hours }) / hoursToTicks(1);
      if (!mustLeave || hoursLeft - asleep > margin) return act({ type: 'sleep', hours });
    }
    return workHere() ?? act(REST);
  }

  /** What they would rather be doing than move on with the leader. */
  function objection(): Clash | null {
    if (sought !== null) return 'wanted-to-look';
    if (goal.kind === 'refuse' && !mustLeave) return 'wanted-to-hide';
    return food === 0 && hasWork(me.position) ? 'wanted-to-search' : null;
  }

  /** Keep an eye out for hidden sites. */
  function lookAbout(): Decision {
    return act(scene ? LEAVE : { type: 'scan' });
  }

  function randomIndex(reach: Reach, test: (tile: Position, steps: number) => boolean): number {
    const fits: number[] = [];
    for (let i = 0; i < reach.size; i++) if (test(reach.tile(i), reach.steps(i))) fits.push(i);
    return fits.length > 0 ? (fits[between(rng, 0, fits.length - 1)] as number) : -1;
  }
}

const isAsleep = ({ activity }: Sighting): boolean => activity?.action.type === 'sleep';

const awakeHours = ({ fatigue }: Contestant): number => fatigue / hoursToTicks(1);

const step = ({ x, y }: Position, letter: string): Position => ({
  x: x + (letter === 'e' ? 1 : letter === 'w' ? -1 : 0),
  y: y + (letter === 's' ? 1 : letter === 'n' ? -1 : 0),
});

const endOf = (from: Position, route: string): Position => [...route].reduce(step, from);

/** Between tiles that share an edge. */
function letterTowards(from: Position, to: Position): string {
  if (to.x !== from.x) return to.x > from.x ? 'e' : 'w';
  return to.y > from.y ? 's' : 'n';
}

/** Update the mind with where they are, how the last search went and where companions are. */
function learn({ me, time, sites, companions, leader }: View, mind: Mind): Mind {
  const companion = companions.find(({ id }) => id === leader) ?? companions[0];
  const looked = isIn(mind.looked, me.position)
    ? mind.looked
    : [...mind.looked, quadrantAt(me.position)];
  const known = {
    ...mind,
    looked,
    companionSeenAt: companion?.position ?? mind.companionSeenAt,
    outOfSightSince: companion || !mind.companionSeenAt ? null : (mind.outOfSightSince ?? time),
  };
  const { searched } = known;
  if (!searched) return known;

  const next = { ...known, searched: null };
  const isDone = searched.found || searched.pickedClean;
  if (siteAt(sites, me.position) || !isDone) return next;
  // Where someone else has been, they are likely to have picked over the surroundings as well.
  const range = searched.pickedClean ? CONFIG.npc.pickedCleanRange : CONFIG.forage.spotRange;
  return { ...next, foraged: remember(known, me.position, range) };
}

/** Add an area that is not worth going back to, forgetting the oldest. */
const remember = ({ foraged }: Mind, position: Position, range: number): Mind['foraged'] =>
  [...foraged, { position, range }].slice(-CONFIG.npc.spotsRemembered);
