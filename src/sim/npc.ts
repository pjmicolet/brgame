import { actionCost } from './actions.ts';
import { temperamentOf, type Character } from './character.ts';
import { clockAt, hoursToTicks, startOfDay } from './clock.ts';
import { isExhausted, isStarving, slowdown } from './condition.ts';
import { CONFIG } from './config.ts';
import { nearbyContestants } from './contacts.ts';
import { feelingToward, firstFeeling, isFondOf, scariestMemory, worstMemory } from './feelings.ts';
import { THINGS } from './furniture.ts';
import { wayToLeader } from './getaway.ts';
import { companionsInSight, groupOf, spotsRemembered } from './groups.ts';
import { distance, quadrantAt, siteAt, terrainAt } from './map.ts';
import { directionOf, explore, nearest, type Reach } from './paths.ts';
import { describePlace, isOpenGround, visibleScene, wayBack } from './places.ts';
import { between, nextInt, type Rng } from './rng.ts';
import { visibleSites } from './knowledge.ts';
import { isBelievedAlive } from './social.ts';
import { placeToWarn } from './warnings.ts';
import type {
  Action,
  Activity,
  Bearing,
  Clash,
  Contestant,
  ContestantId,
  GameState,
  IslandMap,
  Mind,
  Past,
  Position,
  Reason,
  Revenge,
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
  /** Decides for themselves whether to share. That is the player, who may never do so. */
  isPlayer: boolean;
  /** In a building, or searching a spot outdoors. */
  isInside: boolean;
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
  /** How to stay with the leader inside a large place. See `wayToLeader` in getaway.ts. */
  wayToLeader: ReturnType<typeof wayToLeader>;
  /** The player leads, and has promised to look for the person they are seeking. */
  isHelped: boolean;
  /** The room or spot they are searching, if they are in one. */
  scene: Scene | null;
  /** Where they last saw the player, if they want to warn them of someone. */
  warnAt: Position | null;
  /** The rooms they came through, back to the entrance. See `wayBack` in places.ts. */
  wayBack: readonly number[];
}

export interface Decision {
  action: Action;
  mind: Mind;
}

const sightingOf = ({ id, position, activity }: Contestant): Sighting => ({ id, position, activity });

export function viewOf(state: GameState, id: ContestantId): View {
  const me = state.contestants[id] as Contestant;
  return {
    me,
    time: state.time,
    map: state.map,
    zones: state.zones,
    sites: visibleSites(state, id),
    nearby: nearbyContestants(state, id).map(sightingOf),
    companions: companionsInSight(state, id).map((companion) => ({
      ...sightingOf(companion),
      hasFood: companion.items.some(({ kind }) => kind === 'food'),
      isPlayer: companion.mind === null,
      isInside: companion.location !== null,
    })),
    leader: groupOf(state, id)?.leader ?? null,
    wayToLeader: wayToLeader(state, id),
    isHelped: state.goals.some(({ asker, ending }) => asker === id && ending === null),
    scene: visibleScene(state, id),
    warnAt: placeToWarn(state, id),
    wayBack: me.location ? wayBack(describePlace(state, me.location.place), me.location.room) : [],
  };
}

export function createMind(character: Character, past: Past, aloneSince: Ticks): Mind {
  return {
    ...character,
    past,
    outlook: 'steady',
    aloneSince,
    isStarving: false,
    isRobbed: false,
    inClosingArea: false,
    deed: null,
    entered: [],
    pursued: [],
    memories: [],
    revenge: null,
    plan: null,
    weighed: {},
    clash: null,
    keptAwayFor: null,
    askedAt: null,
    askedPlayerAt: null,
    waiting: null,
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

const HUNT = CONFIG.revenge;
const REST: Action = { type: 'rest' };
const LEAVE: Action = { type: 'leave' };
const EVERYWHERE = CONFIG.map.quadrants ** 2 * CONFIG.map.quadrantTiles ** 2;

/** Choose what an NPC who is free to act does next. Draws on `rng`; changes nothing else. */
export function decide(view: View, current: Mind, rng: Rng): Decision {
  const { me, time, map, zones, sites, nearby, companions, scene } = view;
  const temperament = temperamentOf(current.traits);
  const usual = CONFIG.npc.temperaments[temperament];
  const { outlook } = current;
  const { reckless, seekingWanderPercent } = CONFIG.npc;
  const isReckless = outlook === 'take-risks';
  const isSeeking = outlook === 'seek-company';
  // Without hope, people are not quite themselves.
  const temper = {
    ...usual,
    leaveHours: isReckless ? Math.min(usual.leaveHours, reckless.leaveHours) : usual.leaveHours,
    wanderPercent: isReckless
      ? Math.max(usual.wanderPercent, reckless.wanderPercent)
      : isSeeking
        ? seekingWanderPercent
        : usual.wanderPercent,
    avoidsStrangers: usual.avoidsStrangers && !isReckless && !isSeeking,
  };
  const foodSteps = isReckless ? reckless.foodSteps : CONFIG.npc.foodSteps;
  const mind: Mind = { ...learn(view, current) };

  const act = (action: Action): Decision => ({ action, mind });
  /** Go outside, or towards the entrance if there is no way out of this room. */
  const goOut = (): Decision => {
    const [next] = view.wayBack;
    return act(scene?.canLeave || next === undefined ? LEAVE : { type: 'go', room: next });
  };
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
    if (scene) return goOut();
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
  // Someone who goes looking for trouble keeps track of where not to go.
  if (mind.revenge) mind.announcement = { ...mind.announcement, isMissed: false };
  const announced = mind.announcement.isMissed ? [] : zones.announced;
  const isClosing = (position: Position) => isIn(announced, position);
  const mustLeave = me.collar === 'live' && isClosing(me.position);
  /** Places worth going to: not about to close, and not through a zone that is or will be. */
  const lookAround = (maxSteps: number, from = me.position): Reach =>
    explore(map, from, [...zones.active, ...(mustLeave ? [] : announced)], maxSteps);

  const leader = companions.find(({ id }) => id === view.leader);
  const { goal } = mind;
  /** Whom they want to find, and have not. */
  const sought =
    goal.kind === 'protect' &&
    goal.target !== null &&
    isBelievedAlive(mind, goal.target) &&
    !companions.some(({ id }) => id === goal.target)
      ? goal.target
      : null;
  const { revenge } = mind;
  const isRecoveringFirst = revenge?.stage === 'recovering';
  const isAfterThem = revenge !== null && !isRecoveringFirst;
  const plenty = temper.foodWanted + CONFIG.social.goals[goal.kind].foodWanted;
  const foodWanted = outlook === 'give-up' ? 0 : isAfterThem ? Math.min(plenty, HUNT.provisions) : plenty;
  const food = me.items.filter(({ kind }) => kind === 'food').length;
  const isHurt = me.health * 100 < me.maxHealth * (isRecoveringFirst ? HUNT.fitPercent : CONFIG.npc.restBelowHealthPercent);
  // Sleep heals those who are not hungry.
  const isAmongFriends = nearby.every(({ id }) => companions.some((companion) => companion.id === id));
  const isRecovering = isHurt && food > 0 && !isStarving(me, time) && isAmongFriends && !mustLeave;
  const sleepyAfter = temper.sleepyAfterHours - (isRecovering ? CONFIG.npc.hurtSleepsEarlierHours : 0);
  const isTiredAtNight = clockAt(time).isNight && awakeHours(me) >= sleepyAfter;

  // Needs that will not wait.
  const hoursFed = (me.nourishedUntil - time) / hoursToTicks(1);
  if (food > 0 && hoursFed <= CONFIG.npc.eatWhenHoursLeft) return act({ type: 'eat' });

  const pace = 1 + slowdown(me);
  /** Hours it takes to get to a room with a way out. */
  const indoors = scene && !scene.canLeave ? (view.wayBack.length * actionCost(me, { type: 'go', room: 0 })) / hoursToTicks(1) : 0;
  const margin = (companions.length > 0 ? CONFIG.npc.groupLeaveHours : temper.leaveHours) * pace + indoors;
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
  const isLed = leader !== undefined && hoursLeft > CONFIG.npc.ownWayOutHours * pace + indoors;
  if (isUrgent && !isLed) {
    const out = leave();
    if (out) return out;
  }

  if (mind.plan?.type === 'stole-food' && companions.every(isAsleep)) {
    const reach = lookAround(foodSteps);
    const victim = companions.filter(({ hasFood }) => hasFood);
    const isAtThem = (tile: Position) => victim.some(({ position }) => distance(position, tile) === 0);
    const there = walkTo(reach, nearest(reach, isAtThem));
    if (there) return there;
  }

  // Sleep, unless the area would close before waking.
  // Someone who means to slip away waits for the others to fall asleep first.
  const isWaiting = mind.plan !== null && companions.length > 0;
  // The last one awake keeps watch for a while.
  const isOnWatch =
    companions.length > 0 &&
    companions.every(isAsleep) &&
    companions.some(({ activity }) => time - (activity?.startedAt ?? 0) < hoursToTicks(CONFIG.npc.watchHours));
  const isSleepy = isTiredAtNight && !isWaiting && !isOnWatch;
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
  } else {
    // Stay near those who are asleep or fell behind, and make use of the time.
    const waitingFor =
      companions.find(isAsleep) ??
      companions.find(({ position }) => distance(position, me.position) > CONFIG.social.waitBeyond);
    if (waitingFor) {
      const near = isFed() ? null : forageNear(waitingFor.position);
      if (near) return near;
      // With nothing to eat, there is no point in waiting for someone who has no way to get here.
      if (food > 0 || isAsleep(waitingFor) || wayTo(waitingFor.position).index >= 0) {
        return sleepAlong(waitingFor.activity) ?? act(REST);
      }
    }
  }

  if (companions.length === 0 && mind.companionSeenAt) {
    const { companionSeenAt, outOfSightSince } = mind;
    const waited = (time - (outOfSightSince ?? time)) / hoursToTicks(1);
    // The leader stays where they are, or they would all walk past each other.
    const isGivingUp = waited >= CONFIG.npc.waitForCompanionHours;
    if (view.leader === me.id && !isGivingUp) return act(REST);
    const isBack = distance(companionSeenAt, me.position) === 0;
    if (!isGivingUp && !isBack) return rejoin(companionSeenAt) ?? act(REST);
    mind.companionSeenAt = null;
    mind.route = '';
  }

  // The player is in sight, and they have something to tell them.
  const over = goWarn(HUNT.sightSteps);
  if (over) return over;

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
    if (goal.kind === 'score' && goal.target === id && !isRecoveringFirst) return false;
    const { affection, fear } = feelingToward(mind, id, time);
    const isStranger = !me.ties.some((tie) => tie.with === id);
    const isWary = goal.kind === 'refuse' || goal.kind === 'home';
    const keepsAway = temper.avoidsStrangers || (isWary && !isReckless && !isSeeking);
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
    if (apart) {
      const [first] = unwelcome as [Sighting];
      mind.deed = { type: 'hid', who: first.id, reasons: whyAvoid(first.id) };
      return apart;
    }
  }

  if (isHurt && food > 0 && !isStarving(me, time)) return isRecoveringFirst ? hide() : act(REST);

  if (!isFed()) {
    const here = workHere();
    if (here) return here;
    const reach = lookAround(foodSteps);
    const wanted = nearest(reach, (tile) => !isClosing(tile) && hasWork(tile));
    const there = walkTo(reach, wanted);
    if (there) return there;
    // Fields have less to offer, but are better than nothing.
    const isOpenField = terrainAt(map, me.position) === 'field' && !siteAt(sites, me.position);
    if (!scene && isOpenField && !isPickedOver(me.position)) return goSearching();
    // Nothing left around here, so try somewhere else.
    const elsewhere = food === 0 ? wander(CONFIG.npc.wanderSteps) : null;
    if (elsewhere) return elsewhere;
  }

  // Nothing pressing, so there is time for what they are here for.
  if (isAfterThem) {
    const after = revenge.stage === 'arming' ? lookForWeapon() : hunt();
    if (after) return after;
  }
  // For a while they go back to where they last saw the player, whom they want to warn.
  const back = goWarn(CONFIG.revenge.warn.seekSteps);
  if (back) return back;
  if (mind.waiting) {
    const stay = sought !== null && companions.length === 0 && time < mind.waiting.until ? waitAround(mind.waiting.position) : null;
    if (stay) return stay;
    mind.waiting = null;
  }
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

  /**
   * Take a step towards where a companion is, or null if there is no way. An area that closes at
   * dawn is no obstacle while there is plenty of time to get out again.
   */
  function rejoin(position: Position): Decision | null {
    const { reach, index } = wayTo(position);
    return walkTo(reach, index);
  }

  function wayTo(position: Position): { reach: Reach; index: number } {
    const steps = CONFIG.npc.lookForCompanionSteps;
    const isThere = (tile: Position) => distance(tile, position) === 0;
    const around = lookAround(steps);
    const index = nearest(around, isThere);
    if (index >= 0 || hoursLeft <= CONFIG.npc.ownWayOutHours * pace) return { reach: around, index };
    const reach = explore(map, me.position, zones.active, steps);
    return { reach, index: nearest(reach, isThere) };
  }

  /** Has enough food. With company, that means enough for whoever has none as well. */
  function isFed(): boolean {
    const forOthers = companions.length > 0 ? CONFIG.npc.foodForCompany : 0;
    return food >= foodWanted + forOthers + companions.filter(({ hasFood }) => !hasFood).length;
  }

  /** Go and look for someone in an area not tried yet, and start over when there is none. */
  function lookElsewhere(): Decision | null {
    const reach = lookAround(CONFIG.npc.wanderSteps.max);
    const isNew = (tile: Position) => !isClosing(tile) && !isIn(mind.looked, tile);
    const index = randomIndex(reach, isNew);
    if (index < 0) mind.looked = [];
    return walkTo(reach, index);
  }

  /** Look for a weapon in the places where there may be one. Null once there is none left around here. */
  function lookForWeapon(): Decision | null {
    const mayHaveArms = (tile: Position) => {
      const site = siteAt(sites, tile);
      return (site?.kind === 'lot' || site?.kind === 'cache') && hasWork(tile);
    };
    if (mayHaveArms(me.position)) {
      const here = workHere();
      if (here) return here;
    }
    const reach = lookAround(HUNT.armSteps);
    const there = walkTo(reach, nearest(reach, (tile) => !isClosing(tile) && mayHaveArms(tile)));
    if (!there && mind.revenge) mind.revenge = { ...mind.revenge, armUntil: time };
    return there;
  }

  /** Go after someone, by which way they are if they are far off, and else by where they were seen. */
  function hunt(): Decision | null {
    const { heading, lead } = mind.revenge as Revenge;
    if (heading !== null) return headFor(heading) ?? goThrough();
    if (lead && !lead.isChecked) {
      const inside = distance(me.position, lead.position) === 0 ? lookInside() : null;
      if (inside) return inside;
      const reach = lookAround(HUNT.leadSteps);
      const index = nearest(reach, (tile) => !isClosing(tile) && distance(tile, lead.position) === 0);
      const there = index > 0 ? walkTo(reach, index) : null;
      if (there) return there;
      // Either they are here and there is nobody, or there is no way.
      mind.revenge = { ...(mind.revenge as Revenge), lead: { ...lead, isChecked: true } };
    }
    return goThrough();
  }

  /** Go to where the player is or was, if they want to warn them and it is no further than this. */
  function goWarn(within: number): Decision | null {
    const place = view.warnAt;
    if (place === null || distance(me.position, place) > within) return null;
    const reach = lookAround(CONFIG.revenge.warn.seekSteps);
    const index = nearest(reach, (tile) => !isClosing(tile) && distance(tile, place) === 0);
    // Once there, they look around like anyone else.
    return index > 0 ? walkTo(reach, index) : null;
  }

  /** Get as far as possible in a direction, going round what is in the way. */
  function headFor(heading: Bearing): Decision | null {
    const { x, y } = me.position;
    const ahead = (tile: Position) => progress(me.position, tile, heading);
    const aside = (tile: Position) => Math.abs(heading === 'north' || heading === 'south' ? tile.x - x : tile.y - y);
    const near = lookAround(HUNT.strideSteps);
    let [best, most] = [-1, HUNT.strideSteps / 4];
    for (let i = 0; i < near.size; i++) {
      const tile = near.tile(i);
      const gain = ahead(tile) - aside(tile) / 3;
      if (gain > most && !isClosing(tile)) [best, most] = [i, gain];
    }
    if (best >= 0) return walkTo(near, best);
    const far = lookAround(EVERYWHERE);
    return walkTo(far, nearest(far, (tile) => ahead(tile) >= HUNT.aroundTiles && !isClosing(tile)));
  }

  /** How far one gets from one place to another in a direction. */
  function progress(from: Position, to: Position, heading: Bearing): number {
    return { north: from.y - to.y, east: to.x - from.x, south: to.y - from.y, west: from.x - to.x }[heading];
  }

  /** Look around this area, inside its buildings as well, and then go on to the next one. */
  function goThrough(): Decision | null {
    const inside = lookInside();
    if (inside) return inside;
    const { areas, spots } = mind.revenge as Revenge;
    const here = quadrantAt(me.position);
    const isHere = (tile: Position) => distance(quadrantAt(tile), here) === 0;
    const reach = lookAround(HUNT.searchSteps);
    const note = (index: number): Decision | null => {
      if (index < 0) return null;
      const spots = [...(mind.revenge as Revenge).spots, reach.tile(index)].slice(-HUNT.spotsRemembered);
      mind.revenge = { ...(mind.revenge as Revenge), spots };
      return walkTo(reach, index);
    };
    if (!isIn(areas, me.position) && !isClosing(me.position)) {
      const building = nearest(reach, (tile) => isHere(tile) && isUnseenBuilding(tile));
      const inTheOpen = spots.filter((spot) => isHere(spot) && siteAt(sites, spot)?.kind !== 'lot').length;
      const isFresh = (tile: Position) => isHere(tile) && spots.every((spot) => distance(spot, tile) > HUNT.spotRange);
      const next = building >= 0 ? walkTo(reach, building) : inTheOpen < HUNT.spotsPerArea ? note(randomIndex(reach, isFresh)) : null;
      if (next) return next;
      mind.revenge = { ...(mind.revenge as Revenge), areas: [...areas, here].slice(-HUNT.areasRemembered) };
    }
    const seen = (mind.revenge as Revenge).areas;
    const isNew = (tile: Position) => !isHere(tile) && !isClosing(tile) && !isIn(seen, tile);
    // The other was that way when last they knew, so that comes first.
    const { cameBy } = mind.revenge as Revenge;
    const isAhead = (tile: Position) => cameBy !== null && progress(here, quadrantAt(tile), cameBy) > 0;
    const further = cameBy === null ? -1 : randomIndex(reach, (tile) => isNew(tile) && isAhead(tile));
    const onward = further >= 0 ? further : randomIndex(reach, isNew);
    if (onward >= 0) return note(onward);
    // They have been everywhere around here, so they start over with those they went through first.
    mind.revenge = { ...(mind.revenge as Revenge), areas: seen.slice(Math.ceil(seen.length / 2)), spots: [] };
    return note(randomIndex(reach, (tile) => !isHere(tile) && !isClosing(tile)));
  }

  function isUnseenBuilding(tile: Position): boolean {
    const { spots, lead } = mind.revenge as Revenge;
    const kind = siteAt(sites, tile)?.kind;
    // The hospital is only worth it if the other was seen there.
    const isPromising = kind === 'lot' || (kind === 'hospital' && lead !== null && distance(lead.position, tile) === 0);
    return isPromising && !isClosing(tile) && spots.every((spot) => distance(spot, tile) > 0);
  }

  /** Go through the rooms of the building they are at, once. Null if there is none, or they are done with it. */
  function lookInside(): Decision | null {
    if (!isUnseenBuilding(me.position)) return null;
    if (!scene) return goSearching();
    mind.finishedRooms = [...mind.finishedRooms, scene.room];
    const next = scene.doors.find((door) => !mind.finishedRooms.includes(door)) ?? view.wayBack[0];
    if (next !== undefined) return act({ type: 'go', room: next });
    mind.revenge = { ...(mind.revenge as Revenge), spots: [...(mind.revenge as Revenge).spots, me.position].slice(-HUNT.spotsRemembered) };
    return null;
  }

  /** Stay near a place, or go back to it. Null if there is no way, or it is about to close. */
  function waitAround(place: Position): Decision | null {
    if (isClosing(place)) return null;
    if (distance(me.position, place) <= CONFIG.goals.waitSteps) return act(REST);
    const reach = lookAround(CONFIG.npc.wanderSteps.max);
    return walkTo(reach, nearest(reach, (tile) => distance(tile, place) <= CONFIG.goals.waitSteps));
  }

  function whyAvoid(id: ContestantId): Reason[] {
    const { affection, fear } = feelingToward(mind, id, time);
    const reasons: Reason[] = [];
    if (fear >= unwelcomeFromFear) {
      const scare = scariestMemory(mind, id, time);
      reasons.push(
        scare && firstFeeling(mind, id).fear < unwelcomeFromFear
          ? { type: 'memory', memory: scare.kind, of: id, time: scare.time }
          : { type: 'feeling', feeling: 'fear', isHigh: true, toward: id },
      );
    }
    if (affection <= unwelcomeBelow) {
      const grudge = worstMemory(mind, id, time);
      reasons.push(
        grudge && firstFeeling(mind, id).affection > unwelcomeBelow
          ? { type: 'memory', memory: grudge.kind, of: id, time: grudge.time }
          : { type: 'feeling', feeling: 'affection', isHigh: false, toward: id },
      );
    }
    // One thing can be behind both.
    const [first, second] = reasons;
    if (first?.type === 'memory' && second?.type === 'memory' && first.memory === second.memory) reasons.pop();
    if (reasons.length > 0) return reasons;
    if (goal.kind === 'refuse' || goal.kind === 'home') {
      reasons.push({ type: 'goal', goal: goal.kind, target: null });
    }
    if (mind.traits.bold < 50) reasons.push({ type: 'trait', trait: 'bold', isHigh: false });
    return [...reasons, { type: 'situation', situation: 'stranger', about: id }];
  }

  /** Stay out of sight, in a building if there is one in reach, or else among trees. */
  function hide(): Decision {
    const lot = (tile: Position) => siteAt(sites, tile)?.kind === 'lot';
    const forest = (tile: Position) => terrainAt(map, tile) === 'forest' && siteAt(sites, tile)?.kind !== 'hospital';
    if (scene && (lot(me.position) || forest(me.position))) {
      mind.deed = { type: 'holed-up' };
      return act(REST);
    }
    const reach = lookAround(foodSteps);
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
    // For now, the hospital is only of interest to someone who followed their leader into it.
    const isWithLeader = leader !== undefined && leader.isInside && distance(leader.position, tile) === 0;
    if (site?.kind === 'hospital' && !isWithLeader) return false;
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
  function searchOn(here: Scene): Decision | null {
    const { place, room, doors } = here;
    const site = siteAt(sites, me.position);
    // They came here for wild food, and have just noticed that there is more to it.
    if (site && isOpenGround(place)) return goOut();

    const pick = unopenedIn(here);
    if (pick !== null) return act({ type: 'inspect', thing: pick });

    mind.finishedRooms = [...mind.finishedRooms, room];
    const onward = doors.find((door) => !mind.finishedRooms.includes(door));
    // There may be more on the way back to the entrance, so go there before giving up.
    const next = onward ?? view.wayBack[0];
    if (next !== undefined) return act({ type: 'go', room: next });
    if (site) mind.finishedSites = [...mind.finishedSites, site.id];
    else mind.foraged = remember(mind, me.position, CONFIG.forage.spotRange, companions.length);
    return null;
  }

  /**
   * Search on their own for a while, out of the others' way and no further from the leader than
   * they would wait for, or than they already are. `most` is for those who keep closer.
   */
  function forageNear(leader: Position, most: number = CONFIG.social.waitBeyond): Decision | null {
    const isFree = (tile: Position) =>
      companions.every(({ position }) => distance(tile, position) > CONFIG.forage.spotRange);
    if (scene || (hasWork(me.position) && isFree(me.position))) {
      const here = workHere();
      if (here) return here;
    }
    const furthest = Math.max(most, distance(me.position, leader));
    const reach = lookAround(foodSteps);
    // Only where they can walk back from, and not just as the crow flies.
    let around: Reach | null = null;
    const hasWayBack = (tile: Position) => {
      around ??= lookAround(CONFIG.social.forageSteps, leader);
      return around.includes(tile);
    };
    const isGood = (tile: Position) =>
      distance(tile, leader) <= furthest &&
      !isClosing(tile) &&
      hasWork(tile) &&
      isFree(tile) &&
      hasWayBack(tile);
    return walkTo(reach, nearest(reach, isGood));
  }

  /** Stay close to the leader, doing much the same as they do. */
  function followLeader({ position, activity, hasFood, isPlayer }: Companion): Decision | null {
    mind.route = '';
    const inside = stayInRoom(activity);
    if (inside) return inside;
    const doing = activity?.action;
    // Someone hungry with nothing left stays close to whoever may share with them.
    const isBegging = food === 0 && hoursFed <= CONFIG.npc.eatWhenHoursLeft && hasFood && !isPlayer;
    // Others wait for those who fall behind. The player may not, so companions stay closer.
    const isPressing = food === 0 && hoursFed <= CONFIG.npc.eatWhenHoursLeft;
    const isStrict = isPlayer && !isPressing;
    const isBehind = isStrict && (doing?.type === 'move' || distance(position, me.position) > CONFIG.npc.nearPlayerSteps);
    if (!isFed() && !isBegging && !isUrgent && !isBehind && !(doing?.type === 'sleep' && isTiredAtNight && !isOnWatch)) {
      const apart = forageNear(position, isStrict ? CONFIG.npc.nearPlayerSteps : undefined);
      if (apart) return apart;
    }
    if (distance(position, me.position) > 1) {
      const there = rejoin(position);
      // If there is no way for now, such as through an area that is closing, wait for them here. But
      // not with nothing to eat, as they may be waiting too.
      return there ?? (isUrgent ? leave() : null) ?? workHere() ?? (food > 0 ? act(REST) : null);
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
    return sleepAlong(activity) ?? workHere() ?? act(REST);
  }

  /** Inside a large place, be in the same room as the leader. There, they only look through what is in it. */
  function stayInRoom(activity: Activity | null): Decision | null {
    const { wayToLeader: way } = view;
    if (way === null) return null;
    if (way === 'enter') return goSearching();
    if (way !== 'stay') return act(way === 'outside' ? LEAVE : { type: 'go', room: way });
    const thing = scene && !isFed() ? unopenedIn(scene) : null;
    return sleepAlong(activity) ?? (thing === null ? act(REST) : act({ type: 'inspect', thing }));
  }

  /** Something in the room that may be worth a look, or null. */
  function unopenedIn({ things }: Scene): number | null {
    const promising = things.filter(({ kind, isOpened }) => !isOpened && THINGS[kind].suits.length > 0);
    return promising[promising.length > 0 ? nextInt(rng, promising.length) : 0]?.id ?? null;
  }

  /** Sleep for as long as a companion does, so that they are all awake at the same time. */
  function sleepAlong(activity: Activity | null): Decision | null {
    if (activity?.action.type !== 'sleep' || isWaiting || isOnWatch) return null;
    if (awakeHours(me) < CONFIG.npc.sleepAlongAfterHours) return null;
    const left = (activity.endsAt - time) / hoursToTicks(pace);
    const hours = Math.min(CONFIG.actions.maxSleepHours, Math.max(1, Math.ceil(left)));
    const asleep = actionCost(me, { type: 'sleep', hours }) / hoursToTicks(1);
    return !mustLeave || hoursLeft - asleep > margin ? act({ type: 'sleep', hours }) : null;
  }

  /** What they would rather be doing than move on with the leader. */
  function objection(): Clash | null {
    if (revenge?.stage === 'hunting') return 'wanted-to-hunt';
    if (sought !== null) return view.isHelped ? null : 'wanted-to-look';
    if (goal.kind === 'refuse' && !mustLeave) return 'wanted-to-hide';
    return food === 0 && hasWork(me.position) ? 'wanted-to-search' : null;
  }

  /** Keep an eye out for hidden sites. */
  function lookAbout(): Decision {
    return scene ? goOut() : act({ type: 'scan' });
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
  return { ...next, foraged: remember(known, me.position, range, companions.length) };
}

/** Add an area that is not worth going back to, forgetting the oldest. */
const remember = (
  { foraged }: Mind,
  position: Position,
  range: number,
  companions: number,
): Mind['foraged'] => [...foraged, { position, range }].slice(-spotsRemembered(companions));
