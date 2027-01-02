import { clockAt, hoursToTicks } from '../clock.ts';
import { CONFIG } from '../config.ts';
import { isFondOf } from '../feelings.ts';
import { distance } from '../map.ts';
import { wants } from '../own-goals.ts';
import { nearest } from '../paths.ts';
import type { Activity, Clash, Position } from '../types.ts';
import { act, REST, type Context, type Decision } from './context.ts';
import { leave, sleepAlong } from './needs.ts';
import { forageNear, goSearching, hasWork, isFed, unopenedIn, workHere } from './searching.ts';
import { letterTowards } from './tiles.ts';
import { lookAround, rejoin, walk, walkTo, wayTo } from './travel.ts';
import { isAsleep, type Companion } from './view.ts';

/** Someone who means to kill a companion, or to rob one with food, goes up to them once they are all asleep. */
export function sneakUp(ctx: Context): Decision | null {
  const { companions } = ctx.view;
  const { plan, plot } = ctx.mind;
  if ((plan?.type !== 'stole-food' && !plot) || !companions.every(isAsleep)) return null;
  const reach = lookAround(ctx, ctx.foodSteps);
  const victims = companions.filter(({ id, hasFood }) => (plot ? id === plot.victim : hasFood));
  const isAtThem = (tile: Position) => victims.some(({ position }) => distance(position, tile) === 0);
  return walkTo(ctx, reach, nearest(reach, isAtThem));
}

/** Wait outside the base for someone who may still be inside. */
export function linger(ctx: Context): Decision | null {
  const { view, mind, sought, temper } = ctx;
  const { me, time, companions } = view;
  if (mind.lingerUntil === null) {
    const isExpecting = me.ties.some((tie) => isFondOf(mind, tie.with, time));
    const extra = sought === null ? 0 : CONFIG.social.seekerLingerHours;
    mind.lingerUntil = time + (isExpecting ? hoursToTicks(temper.lingerHours + extra) : 0);
  }
  return time < mind.lingerUntil && companions.length === 0 ? act(ctx, REST) : null;
}

/** Follow the leader, or else wait for the others. */
export function stayTogether(ctx: Context): Decision | null {
  return ctx.leader ? followLeader(ctx, ctx.leader) : waitForOthers(ctx);
}

/** Stay near those who are asleep or fell behind, and make use of the time. */
function waitForOthers(ctx: Context): Decision | null {
  const { me, companions } = ctx.view;
  const waitingFor =
    companions.find(isAsleep) ??
    companions.find(({ position }) => distance(position, me.position) > CONFIG.social.waitBeyond);
  if (!waitingFor) return null;
  const near = isFed(ctx) ? null : forageNear(ctx, waitingFor.position);
  if (near) return near;
  // With nothing to eat, there is no point in waiting for someone who has no way to get here.
  if (ctx.food > 0 || isAsleep(waitingFor) || wayTo(ctx, waitingFor.position).index >= 0) {
    return sleepAlong(ctx, waitingFor.activity) ?? act(ctx, REST);
  }
  return null;
}

/** Go back to where they last saw their companions, and wait there for a while. */
export function findCompanions(ctx: Context): Decision | null {
  const { view, mind } = ctx;
  const { me, time, companions, leader } = view;
  const { companionSeenAt, outOfSightSince } = mind;
  if (companions.length > 0 || !companionSeenAt) return null;
  const waited = (time - (outOfSightSince ?? time)) / hoursToTicks(1);
  // The leader stays where they are, or they would all walk past each other.
  const isGivingUp = waited >= CONFIG.npc.waitForCompanionHours;
  if (leader === me.id && !isGivingUp) return act(ctx, REST);
  const isBack = distance(companionSeenAt, me.position) === 0;
  if (!isGivingUp && !isBack) return rejoin(ctx, companionSeenAt) ?? act(ctx, REST);
  mind.companionSeenAt = null;
  mind.route = '';
  return null;
}

/** Stay close to the leader, doing much the same as they do. */
function followLeader(ctx: Context, { position, activity, hasFood, isPlayer }: Companion): Decision | null {
  const { view, mind, food, hoursFed, isUrgent, isTiredAtNight, isOnWatch } = ctx;
  const { me, time } = view;
  mind.route = '';
  const inside = stayInRoom(ctx, activity);
  if (inside) return inside;
  const doing = activity?.action;
  // Someone hungry with nothing left stays close to whoever may share with them.
  const isBegging = food === 0 && hoursFed <= CONFIG.npc.eatWhenHoursLeft && hasFood && !isPlayer;
  // Others wait for those who fall behind. The player may not, so companions stay closer.
  const isPressing = food === 0 && hoursFed <= CONFIG.npc.eatWhenHoursLeft;
  const isStrict = isPlayer && !isPressing;
  const isBehind = isStrict && (doing?.type === 'move' || distance(position, me.position) > CONFIG.npc.nearPlayerSteps);
  if (!isFed(ctx) && !isBegging && !isUrgent && !isBehind && !(doing?.type === 'sleep' && isTiredAtNight && !isOnWatch)) {
    const apart = forageNear(ctx, position, isStrict ? CONFIG.npc.nearPlayerSteps : undefined);
    if (apart) return apart;
  }
  if (distance(position, me.position) > 1) {
    const there = rejoin(ctx, position);
    // If there is no way for now, such as through an area that is closing, wait for them here. But
    // not with nothing to eat, as they may be waiting too.
    return there ?? (isUrgent ? leave(ctx) : null) ?? workHere(ctx) ?? (food > 0 ? act(ctx, REST) : null);
  }
  if (doing?.type === 'move') {
    const { day } = clockAt(time);
    if (mind.weighed.clash !== day) mind.clash ??= objection(ctx);
    // Head for where they are going, by way of where they are now.
    const letter = doing.direction.charAt(0);
    const same = distance(position, me.position) === 0;
    mind.route = same ? letter : letterTowards(me.position, position);
    return walk(ctx);
  }
  return sleepAlong(ctx, activity) ?? workHere(ctx) ?? act(ctx, REST);
}

/** Inside a large place, be in the same room as the leader. There, they only look through what is in it. */
function stayInRoom(ctx: Context, activity: Activity | null): Decision | null {
  const { wayToLeader: way, scene } = ctx.view;
  if (way === null) return null;
  if (way === 'enter') return goSearching(ctx);
  if (way !== 'stay') return act(ctx, way === 'outside' ? { type: 'leave' } : { type: 'go', room: way });
  const thing = scene && !isFed(ctx) ? unopenedIn(ctx, scene) : null;
  return sleepAlong(ctx, activity) ?? act(ctx, thing === null ? REST : { type: 'inspect', thing });
}

/** What they would rather be doing than move on with the leader. */
function objection(ctx: Context): Clash | null {
  const { view, mind, revenge, sought, mustLeave, food } = ctx;
  if (revenge?.stage === 'hunting') return 'wanted-to-hunt';
  if (sought !== null) return view.isHelped ? null : 'wanted-to-look';
  if (wants(mind, 'stop-killing') && !mustLeave) return 'wanted-to-hide';
  return food === 0 && hasWork(ctx, view.me.position) ? 'wanted-to-search' : null;
}
