import { actionCost } from '../actions.ts';
import { temperamentOf } from '../character.ts';
import { clockAt, hoursToTicks, startOfDay } from '../clock.ts';
import { isStarving, slowdown } from '../condition.ts';
import { CONFIG } from '../config.ts';
import { suspects } from '../feelings.ts';
import { isBelievedAlive } from '../memories.ts';
import { foodWantedFor, targetOf, wants } from '../own-goals.ts';
import { nextInt, type Rng } from '../rng.ts';
import type { Action, Contestant, ContestantId, Mind, Position, Revenge, Ticks, Zones } from '../types.ts';
import { learn } from './mind.ts';
import { isIn } from './tiles.ts';
import { isAsleep, type Companion, type View } from './view.ts';

export interface Decision {
  action: Action;
  mind: Mind;
}

/**
 * What every step of one decision works from. Built once, at the start, and passed along.
 *
 * `mind` is a copy that belongs to this decision, and steps change it in place: the route, what
 * they searched, how far their revenge got. Later steps read those changes, also when the step
 * that made them returned null, so the order of the steps matters. The same goes for draws on
 * `rng`. Everything else stays as it was at the start.
 */
export interface Context {
  readonly view: View;
  readonly mind: Mind;
  readonly rng: Rng;

  readonly temper: Temper;
  readonly isReckless: boolean;
  readonly isSeeking: boolean;
  readonly foodSteps: number;

  /** When areas close next, and the hours until then. */
  readonly nextDawn: Ticks;
  readonly hoursLeft: number;
  /** The areas about to close, as far as they know. */
  readonly announced: readonly Position[];
  readonly mustLeave: boolean;
  /** How long before the area closes they want to be on their way. */
  readonly margin: number;
  readonly isUrgent: boolean;
  /** How much longer everything takes in their condition: 1 is normal. */
  readonly pace: number;
  /** Hours it takes to get to a room with a way out. */
  readonly indoors: number;

  /** Whom they follow, if in sight. */
  readonly leader: Companion | undefined;
  /** Whom they want to find, and have not. */
  readonly sought: ContestantId | null;
  /** As it was at the start. `mind.revenge` has what changed since. */
  readonly revenge: Revenge | null;
  readonly isRecoveringFirst: boolean;

  readonly food: number;
  readonly foodWanted: number;
  readonly hoursFed: number;
  readonly isHurt: boolean;
  /** Nobody but companions around, as far as they know. */
  readonly isAmongFriends: boolean;
  readonly isTiredAtNight: boolean;
  /** The player has woken them, and is up as well. */
  readonly isStayingUp: boolean;
  readonly isWaiting: boolean;
  readonly isOnWatch: boolean;
}

type Temper = ReturnType<typeof temperOf>;

export const REST: Action = { type: 'rest' };

export const act = ({ mind }: Context, action: Action): Decision => ({ action, mind });

export const isClosing = ({ announced }: Context, position: Position): boolean => isIn(announced, position);

export const awakeHours = ({ fatigue }: Contestant): number => fatigue / hoursToTicks(1);

/** Draws on `rng` once a day, for whether they miss the announcement. */
export function createContext(view: View, current: Mind, rng: Rng): Context {
  const { me, time, companions, scene } = view;
  const temper = temperOf(current);
  const mind: Mind = { ...learn(view, current) };

  const nextDawn = startOfDay(clockAt(time).day + 1);
  const hoursLeft = (nextDawn - time) / hoursToTicks(1);
  const announced = hearAnnouncement(view, mind, rng, temper.missesPercent, nextDawn);
  const mustLeave = me.collar === 'live' && isIn(announced, me.position);

  const pace = 1 + slowdown(me);
  const indoors = scene && !scene.canLeave ? (view.wayBack.length * actionCost(me, { type: 'go', room: 0 })) / hoursToTicks(1) : 0;
  const margin = (companions.length > 0 ? CONFIG.npc.groupLeaveHours : temper.leaveHours) * pace + indoors;

  return {
    view,
    mind,
    rng,
    temper,
    isReckless: current.outlook === 'take-risks',
    isSeeking: current.outlook === 'seek-company',
    foodSteps: current.outlook === 'take-risks' ? CONFIG.npc.reckless.foodSteps : CONFIG.npc.foodSteps,
    nextDawn,
    hoursLeft,
    announced,
    mustLeave,
    margin,
    isUrgent: mustLeave && hoursLeft <= margin,
    pace,
    indoors,
    leader: companions.find(({ id }) => id === view.leader),
    sought: soughtBy(view, mind),
    ...needsOf(view, mind, temper, mustLeave),
    isStayingUp: time < (mind.staysUpUntil ?? 0) && companions.some((companion) => companion.isPlayer && !isAsleep(companion)),
    // Someone who means to slip away, or to kill one of them, waits for the others to fall asleep first.
    isWaiting: (mind.plan !== null || mind.plot !== undefined) && companions.length > 0,
    // The last one awake keeps watch for a while. Nobody sleeps beside someone they suspect if they can help it.
    isOnWatch:
      companions.some(({ id }) => suspects(mind, id)) ||
      (companions.length > 0 &&
        companions.every(isAsleep) &&
        companions.some(({ activity }) => time - (activity?.startedAt ?? 0) < hoursToTicks(CONFIG.npc.watchHours))),
  };
}

function temperOf(mind: Mind) {
  const usual = CONFIG.npc.temperaments[temperamentOf(mind)];
  const { reckless, seekingWanderPercent } = CONFIG.npc;
  const isReckless = mind.outlook === 'take-risks';
  const isSeeking = mind.outlook === 'seek-company';
  // Without hope, people are not quite themselves.
  return {
    ...usual,
    leaveHours: isReckless ? Math.min(usual.leaveHours, reckless.leaveHours) : usual.leaveHours,
    wanderPercent: isReckless
      ? Math.max(usual.wanderPercent, reckless.wanderPercent)
      : isSeeking
        ? seekingWanderPercent
        : usual.wanderPercent,
    avoidsStrangers: usual.avoidsStrangers && !isReckless && !isSeeking,
  };
}

/** The areas they know are about to close. Keeps in `mind` whether they missed the announcement. */
function hearAnnouncement(
  { me, time, zones, companions }: View,
  mind: Mind,
  rng: Rng,
  missesPercent: number,
  nextDawn: Ticks,
): Zones['announced'] {
  if (mind.announcement.until <= time) {
    // Anyone would notice that their own area was named, but the rest can pass them by.
    const isMissed = !isIn(zones.announced, me.position) && nextInt(rng, 100) < missesPercent;
    mind.announcement = { isMissed, until: nextDawn };
  }
  // Companions tell each other.
  if (companions.length > 0) mind.announcement = { ...mind.announcement, isMissed: false };
  // Someone who goes looking for trouble keeps track of where not to go.
  if (mind.revenge || mind.prowl) mind.announcement = { ...mind.announcement, isMissed: false };
  return mind.announcement.isMissed ? [] : zones.announced;
}

function soughtBy({ companions }: View, mind: Mind): ContestantId | null {
  const target = targetOf(mind);
  if (!wants(mind, 'find') || target === null || !isBelievedAlive(mind, target)) return null;
  return companions.some(({ id }) => id === target) ? null : target;
}

/** What they need, and how badly. Someone who hunts makes do with less. */
function needsOf({ me, time, nearby, companions }: View, mind: Mind, temper: Temper, mustLeave: boolean) {
  const { revenge, prowl, outlook } = mind;
  const { provisions, fitPercent } = CONFIG.revenge;
  const isRecoveringFirst = revenge?.stage === 'recovering';
  const isHunting = prowl !== undefined || (revenge !== null && !isRecoveringFirst);
  const plenty = temper.foodWanted + foodWantedFor(mind);
  const foodWanted = outlook === 'give-up' ? 0 : isHunting ? Math.min(plenty, provisions) : plenty;
  const food = me.items.filter(({ kind }) => kind === 'food').length;
  const usualRest = prowl ? CONFIG.killers.breakOffPercent : CONFIG.npc.restBelowHealthPercent;
  const isHurt = me.health * 100 < me.maxHealth * (isRecoveringFirst ? fitPercent : usualRest);
  // Sleep heals those who are not hungry.
  const isAmongFriends = nearby.every(({ id }) => companions.some((companion) => companion.id === id));
  const isRecovering = isHurt && food > 0 && !isStarving(me, time) && isAmongFriends && !mustLeave;
  const sleepyAfter = temper.sleepyAfterHours - (isRecovering ? CONFIG.npc.hurtSleepsEarlierHours : 0);
  const isTiredAtNight = clockAt(time).isNight && awakeHours(me) >= sleepyAfter;
  const hoursFed = (me.nourishedUntil - time) / hoursToTicks(1);
  return { revenge, isRecoveringFirst, food, foodWanted, hoursFed, isHurt, isAmongFriends, isTiredAtNight };
}
