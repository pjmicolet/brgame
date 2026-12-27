import { actionCost } from './actions.ts';
import { clockAt, hoursToTicks, startOfDay } from './clock.ts';
import { isExhausted, isStarving, slowdown } from './condition.ts';
import { CONFIG } from './config.ts';
import { nearbyContestants } from './contacts.ts';
import { distance, quadrantAt, siteAt, terrainAt } from './map.ts';
import { directionOf, explore, nearest, type Reach } from './paths.ts';
import { between, nextInt, type Rng } from './rng.ts';
import { visibleSites } from './search.ts';
import type {
  Action,
  Activity,
  Contestant,
  ContestantId,
  GameState,
  IslandMap,
  Mind,
  Position,
  Ticks,
  TieKind,
  VisibleSite,
  Zones,
} from './types.ts';

/** What can be seen of someone else: that they are there, and what they are doing. */
interface Sighting {
  id: ContestantId;
  position: Position;
  activity: Activity | null;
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
}

export interface Decision {
  action: Action;
  mind: Mind;
}

export function viewOf(state: GameState, id: ContestantId): View {
  return {
    me: state.contestants[id] as Contestant,
    time: state.time,
    map: state.map,
    zones: state.zones,
    sites: visibleSites(state, id),
    nearby: nearbyContestants(state, id).map(({ id, position, activity }) => ({
      id,
      position,
      activity,
    })),
  };
}

export function createMind(rng: Rng): Mind {
  const { temperaments } = CONFIG.npc;
  const names = Object.keys(temperaments) as (keyof typeof temperaments)[];
  return {
    temperament: names[nextInt(rng, names.length)] as keyof typeof temperaments,
    route: '',
    lingerUntil: null,
    hasScattered: false,
    searched: null,
    failures: 0,
    foraged: [],
    finishedSites: [],
    friendSeenAt: null,
  };
}

const isFriendly = (kind: TieKind): boolean => kind !== 'ex' && kind !== 'rival';

const isIn = (zones: readonly Position[], position: Position): boolean => {
  const { x, y } = quadrantAt(position);
  return zones.some((zone) => zone.x === x && zone.y === y);
};

const REST: Action = { type: 'rest' };
const SEARCH: Action = { type: 'search' };
const EVERYWHERE = CONFIG.map.quadrants ** 2 * CONFIG.map.quadrantTiles ** 2;

/** Choose what an NPC who is free to act does next. Draws on `rng`; changes nothing else. */
export function decide(view: View, current: Mind, rng: Rng): Decision {
  const { me, time, map, zones, sites, nearby } = view;
  const temper = CONFIG.npc.temperaments[current.temperament];
  const mind: Mind = { ...learn(view, current) };

  const act = (action: Action): Decision => ({ action, mind });
  /** Take the next step of the route, or null if there is none or it has become deadly. */
  const walk = (): Decision | null => {
    const direction = directionOf(mind.route.charAt(0));
    if (!direction) return null;
    const next = step(me.position, mind.route.charAt(0));
    const arrival = time + actionCost(me, { type: 'move', direction });
    const deadly = arrival >= nextDawn ? zones.announced : zones.active;
    if (me.collar === 'live' && isIn(deadly, next)) {
      mind.route = '';
      return null;
    }
    mind.route = mind.route.slice(1);
    mind.failures = 0;
    return act({ type: 'move', direction });
  };
  const walkTo = (reach: Reach, index: number): Decision | null => {
    if (index < 0) return null;
    mind.route = reach.routeTo(index);
    return walk();
  };

  const nextDawn = startOfDay(clockAt(time).day + 1);
  const hoursLeft = (nextDawn - time) / hoursToTicks(1);
  const isClosing = (position: Position) => isIn(zones.announced, position);
  const mustLeave = me.collar === 'live' && isClosing(me.position);
  /** Places worth going to: not about to close, and not through a zone that is or will be. */
  const lookAround = (maxSteps: number): Reach =>
    explore(map, me.position, [...zones.active, ...(mustLeave ? [] : zones.announced)], maxSteps);

  const friends = nearby.filter(({ id }) => tieWith(me, id, true));
  const leader = [...friends].sort((a, b) => a.id - b.id).find(({ id }) => id < me.id);
  const isTiredAtNight = clockAt(time).isNight && awakeHours(me) >= temper.sleepyAfterHours;

  // Needs that will not wait.
  const food = me.items.filter(({ kind }) => kind === 'food').length;
  const hoursFed = (me.nourishedUntil - time) / hoursToTicks(1);
  if (food > 0 && hoursFed <= CONFIG.npc.eatWhenHoursLeft) return act({ type: 'eat' });

  const pace = 1 + slowdown(me);
  const margin = (friends.length > 0 ? CONFIG.npc.groupLeaveHours : temper.leaveHours) * pace;
  const leave = (): Decision | null => {
    if (mind.route !== '' && !isClosing(endOf(me.position, mind.route))) {
      const onTheWay = walk();
      if (onTheWay) return onTheWay;
    }
    const reach = explore(map, me.position, zones.active, EVERYWHERE);
    return walkTo(reach, nearest(reach, (tile) => !isClosing(tile)));
  };
  if (mustLeave && hoursLeft <= margin) {
    const out = leave();
    if (out) return out;
  }

  // Sleep, unless the area would close before waking.
  if (isTiredAtNight || awakeHours(me) >= CONFIG.npc.sleepAnywayAfterHours || isExhausted(me)) {
    const { minHours, maxHours } = CONFIG.npc.sleep;
    const needed = Math.ceil(awakeHours(me) / CONFIG.sleep.recoveryPerHour);
    const hours = Math.min(maxHours, Math.max(minHours, needed));
    const asleep = actionCost(me, { type: 'sleep', hours }) / hoursToTicks(1);
    // Those already on their way out have their mind on it.
    const isCareless = mind.route === '' && nextInt(rng, 100) < temper.carelessPercent;
    if (mustLeave && hoursLeft - asleep <= margin && !isCareless) {
      const out = leave();
      if (out) return out;
    }
    mind.route = '';
    return act({ type: 'sleep', hours });
  }

  // Wait outside the base for a friend who may still be inside.
  if (mind.lingerUntil === null) {
    const hasFriend = me.ties.some(({ kind }) => isFriendly(kind));
    mind.lingerUntil = time + (hasFriend ? hoursToTicks(temper.lingerHours) : 0);
  }
  if (time < mind.lingerUntil && friends.length === 0) return act(REST);

  if (leader) {
    const together = followLeader(leader);
    if (together) return together;
  } else if (friends.some(({ activity }) => activity && activity.action.type !== 'move')) {
    // Lead only when everyone can come along.
    const asleep = friends.some(({ activity }) => activity?.action.type === 'sleep');
    return (asleep ? null : shuffleAbout()) ?? workHere() ?? act(REST);
  }

  if (friends.length === 0 && mind.friendSeenAt) {
    const { friendSeenAt } = mind;
    mind.friendSeenAt = null;
    const reach = lookAround(CONFIG.npc.lookForFriendSteps);
    const back = walkTo(reach, nearest(reach, (tile) => distance(tile, friendSeenAt) === 0));
    if (back) return back;
  }

  const onward = walk();
  if (onward) return onward;

  if (!mind.hasScattered) {
    mind.hasScattered = true;
    const away = wander(CONFIG.npc.scatterSteps);
    if (away) return away;
  }

  const unwelcome = nearby.filter(
    ({ id }) => tieWith(me, id, false) || (temper.avoidsStrangers && !tieWith(me, id, true)),
  );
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

  if (food < temper.foodWanted) {
    const here = workHere();
    if (here) return here;
    const reach = lookAround(CONFIG.npc.foodSteps);
    const wanted = nearest(reach, (tile) => !isClosing(tile) && hasWork(tile));
    const there = walkTo(reach, wanted);
    if (there) return there;
    // Fields have less to offer, but are better than nothing.
    if (terrainAt(map, me.position) === 'field' && !isPickedOver(me.position)) return act(SEARCH);
  }

  // Nothing pressing.
  const mood = nextInt(rng, 100);
  if (mood < temper.wanderPercent) {
    const goal = wander(CONFIG.npc.wanderSteps);
    if (goal) return goal;
  }
  return act(mood % 2 === 0 ? { type: 'scan' } : REST);

  /** Set off for a random place, about as likely in any direction as there is land that way. */
  function wander({ min, max }: { min: number; max: number }): Decision | null {
    const reach = lookAround(max);
    const isFar = (tile: Position, steps: number) => steps >= min && !isClosing(tile);
    return walkTo(reach, randomIndex(reach, isFar));
  }

  /** Whether there may be something to find on a tile, as far as this NPC knows. */
  function hasWork(tile: Position): boolean {
    const site = siteAt(sites, tile);
    if (site) return site.kind !== 'base' && !mind.finishedSites.includes(site.id);
    return terrainAt(map, tile) === 'forest' && !isPickedOver(tile);
  }

  function isPickedOver(tile: Position): boolean {
    return mind.foraged.some(({ position, range }) => distance(position, tile) <= range);
  }

  function workHere(): Decision | null {
    return hasWork(me.position) ? act(SEARCH) : null;
  }

  /** Stay close to the one with the lowest id, doing much the same as they do. */
  function followLeader({ position, activity }: Sighting): Decision | null {
    mind.route = '';
    const doing = activity?.action;
    if (distance(position, me.position) > 1) {
      const reach = lookAround(CONFIG.npc.lookForFriendSteps);
      return walkTo(reach, nearest(reach, (tile) => distance(tile, position) === 0));
    }
    if (doing?.type === 'move') {
      // Head for where they are going, by way of where they are now.
      const letter = doing.direction.charAt(0);
      const same = distance(position, me.position) === 0;
      mind.route = same ? letter : letterTowards(me.position, position);
      return walk();
    }
    if (doing?.type === 'sleep' && awakeHours(me) >= CONFIG.npc.sleepAlongAfterHours) {
      const left = ((activity?.endsAt ?? time) - time) / hoursToTicks(pace);
      const hours = Math.min(CONFIG.actions.maxSleepHours, Math.max(1, Math.ceil(left)));
      const asleep = actionCost(me, { type: 'sleep', hours }) / hoursToTicks(1);
      if (!mustLeave || hoursLeft - asleep > margin) return act({ type: 'sleep', hours });
    }
    return workHere() ?? act(REST);
  }

  /** Pass a few minutes by stepping to a tile next door. */
  function shuffleAbout(): Decision | null {
    const reach = lookAround(1);
    return walkTo(reach, reach.size > 1 ? 1 : -1);
  }

  function randomIndex(reach: Reach, test: (tile: Position, steps: number) => boolean): number {
    const fits: number[] = [];
    for (let i = 0; i < reach.size; i++) if (test(reach.tile(i), reach.steps(i))) fits.push(i);
    return fits.length > 0 ? (fits[between(rng, 0, fits.length - 1)] as number) : -1;
  }
}

const awakeHours = ({ fatigue }: Contestant): number => fatigue / hoursToTicks(1);

const tieWith = ({ ties }: Contestant, id: ContestantId, friendly: boolean): boolean =>
  ties.some((tie) => tie.with === id && isFriendly(tie.kind) === friendly);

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

/** Update the mind with how the last search went and where friends are. */
function learn({ me, sites, nearby }: View, mind: Mind): Mind {
  const friend = nearby.find(({ id }) => tieWith(me, id, true));
  const known = friend ? { ...mind, friendSeenAt: friend.position } : mind;
  const { searched } = known;
  if (!searched) return known;

  const failures = searched.found ? 0 : known.failures + 1;
  const site = siteAt(sites, me.position);
  const givesUp = failures >= CONFIG.npc.searchTries;
  const next = { ...known, searched: null, failures };
  if (site) {
    return givesUp ? { ...next, finishedSites: [...known.finishedSites, site.id] } : next;
  }
  if (!searched.found && !searched.pickedClean && !givesUp) return next;
  // Where someone else has been, they are likely to have picked over the surroundings as well.
  const range = searched.pickedClean ? CONFIG.npc.pickedCleanRange : CONFIG.forage.spotRange;
  const foraged = [...known.foraged, { position: me.position, range }];
  return { ...next, foraged: foraged.slice(-CONFIG.npc.spotsRemembered) };
}
