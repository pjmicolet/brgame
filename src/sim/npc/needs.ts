import { actionCost } from '../actions.ts';
import { loadableGuns } from '../ammunition.ts';
import { hoursToTicks } from '../clock.ts';
import { isExhausted, isStarving, sleepNeeded } from '../condition.ts';
import { CONFIG } from '../config.ts';
import { explore, nearest } from '../paths.ts';
import type { Activity, MedicineType } from '../types.ts';
import { act, awakeHours, isClosing, REST, type Context, type Decision } from './context.ts';
import { hide } from './hiding.ts';
import { endOf } from './tiles.ts';
import { EVERYWHERE, walk, walkTo } from './travel.ts';

export function eat(ctx: Context): Decision | null {
  return ctx.food > 0 && ctx.hoursFed <= CONFIG.npc.eatWhenHoursLeft ? act(ctx, { type: 'eat' }) : null;
}

/** Treat their wounds when nobody is around, with the best they have that does not go to waste. */
export function treatWounds(ctx: Context): Decision | null {
  const { isAmongFriends, mustLeave, hoursLeft, margin } = ctx;
  const { me } = ctx.view;
  if (!isAmongFriends) return null;
  const medicine = BEST_FIRST.find(
    (type) => me.items.some((item) => item.type === type) && me.maxHealth - me.health >= CONFIG.medicine[type].healing,
  );
  if (!medicine) return null;
  const action = { type: 'use-medicine', medicine } as const;
  const hoursTaken = actionCost(me, action) / hoursToTicks(1);
  return mustLeave && hoursLeft - hoursTaken <= margin ? null : act(ctx, action);
}

const BEST_FIRST: readonly MedicineType[] = ['medicine-kit', 'bandages'];

export function loadGun(ctx: Context): Decision | null {
  const [first] = loadableGuns(ctx.view.me.items);
  return first && ctx.isAmongFriends ? act(ctx, { type: 'load-gun', gun: first.gun }) : null;
}

/** Get out of an area that is about to close, if it is time to. */
export function leaveInTime(ctx: Context): Decision | null {
  const { leader, hoursLeft, pace, indoors, isUrgent } = ctx;
  // Companions leave together, unless it gets late.
  const isLed = leader !== undefined && hoursLeft > CONFIG.npc.ownWayOutHours * pace + indoors;
  return isUrgent && !isLed ? leave(ctx) : null;
}

export function leave(ctx: Context): Decision | null {
  const { mind, view } = ctx;
  const { me, map, zones } = view;
  if (mind.route !== '' && !isClosing(ctx, endOf(me.position, mind.route))) {
    const onTheWay = walk(ctx);
    if (onTheWay) return onTheWay;
  }
  const reach = explore(map, me.position, zones.active, EVERYWHERE);
  return walkTo(ctx, reach, nearest(reach, (tile) => !isClosing(ctx, tile)));
}

/** Sleep, unless the area would close before waking. */
export function sleep(ctx: Context): Decision | null {
  const { mind, isTiredAtNight, isStayingUp, isWaiting, isOnWatch, mustLeave, hoursLeft, margin } = ctx;
  const { me } = ctx.view;
  if (isStayingUp && !isExhausted(me)) return null;
  const isSleepy = isTiredAtNight && !isWaiting && !isOnWatch;
  if (!isSleepy && awakeHours(me) < CONFIG.npc.sleepAnywayAfterHours && !isExhausted(me)) return null;
  const { minHours, maxHours } = CONFIG.npc.sleep;
  const needed = Math.ceil(awakeHours(me) / CONFIG.sleep.recoveryPerHour);
  const hours = sleepNeeded(me, Math.min(maxHours, Math.max(minHours, needed)));
  const asleep = actionCost(me, { type: 'sleep', hours }) / hoursToTicks(1);
  if (mustLeave && hoursLeft - asleep <= margin) {
    const out = leave(ctx);
    if (out) return out;
  }
  mind.route = '';
  return act(ctx, { type: 'sleep', hours });
}

/** Sleep for as long as a companion does, so that they are all awake at the same time. */
export function sleepAlong(ctx: Context, activity: Activity | null): Decision | null {
  const { isStayingUp, isWaiting, isOnWatch, pace, mustLeave, hoursLeft, margin } = ctx;
  const { me, time } = ctx.view;
  if (activity?.action.type !== 'sleep' || isStayingUp || isWaiting || isOnWatch) return null;
  if (awakeHours(me) < CONFIG.npc.sleepAlongAfterHours) return null;
  const left = (activity.endsAt - time) / hoursToTicks(pace);
  const hours = Math.min(CONFIG.actions.maxSleepHours, Math.max(1, Math.ceil(left)));
  const asleep = actionCost(me, { type: 'sleep', hours }) / hoursToTicks(1);
  return !mustLeave || hoursLeft - asleep > margin ? act(ctx, { type: 'sleep', hours }) : null;
}

/** Let wounds heal, out of sight if there is a score to settle afterwards. */
export function recover(ctx: Context): Decision | null {
  const { me, time } = ctx.view;
  if (!ctx.isHurt || ctx.food === 0 || isStarving(me, time)) return null;
  return ctx.isRecoveringFirst ? hide(ctx) : act(ctx, REST);
}
