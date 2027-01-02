import { CONFIG } from '../config.ts';
import { distance } from '../map.ts';
import { wants } from '../own-goals.ts';
import { nearest } from '../paths.ts';
import { nextInt } from '../rng.ts';
import type { Position } from '../types.ts';
import { act, isClosing, REST, type Context, type Decision } from './context.ts';
import { hide } from './hiding.ts';
import { isIn } from './tiles.ts';
import { goOut, lookAround, randomIndex, walkTo, wander } from './travel.ts';

/** Once, at the start: get away from where everyone comes out. */
export function scatter(ctx: Context): Decision | null {
  if (ctx.mind.hasScattered) return null;
  ctx.mind.hasScattered = true;
  return wander(ctx, CONFIG.npc.scatterSteps);
}

/** Go to where the player is or was, if they want to warn them and it is no further than this. */
export function goWarn(ctx: Context, within: number): Decision | null {
  const { me, warnAt: place } = ctx.view;
  if (place === null || distance(me.position, place) > within) return null;
  const reach = lookAround(ctx, CONFIG.revenge.warn.seekSteps);
  const index = nearest(reach, (tile) => !isClosing(ctx, tile) && distance(tile, place) === 0);
  // Once there, they look around like anyone else.
  return index > 0 ? walkTo(ctx, reach, index) : null;
}

/** Stay around for word from the player, for as long as they are still looking for someone. */
export function keepWaiting(ctx: Context): Decision | null {
  const { view, mind, sought } = ctx;
  if (!mind.waiting) return null;
  const isStaying = sought !== null && view.companions.length === 0 && view.time < mind.waiting.until;
  const stay = isStaying ? waitAround(ctx, mind.waiting.position) : null;
  if (!stay) mind.waiting = null;
  return stay;
}

/** Stay near a place, or go back to it. Null if there is no way, or it is about to close. */
function waitAround(ctx: Context, place: Position): Decision | null {
  if (isClosing(ctx, place)) return null;
  if (distance(ctx.view.me.position, place) <= CONFIG.goals.waitSteps) return act(ctx, REST);
  const reach = lookAround(ctx, CONFIG.npc.wanderSteps.max);
  return walkTo(ctx, reach, nearest(reach, (tile) => distance(tile, place) <= CONFIG.goals.waitSteps));
}

/** Stay hidden if they want no killing, or look for whoever they want to find. */
export function pursueGoal(ctx: Context): Decision | null {
  if (wants(ctx.mind, 'stop-killing')) return hide(ctx);
  return ctx.sought === null ? null : lookElsewhere(ctx);
}

/** Go and look for someone in an area not tried yet, and start over when there is none. */
function lookElsewhere(ctx: Context): Decision | null {
  const { mind } = ctx;
  const reach = lookAround(ctx, CONFIG.npc.wanderSteps.max);
  const isNew = (tile: Position) => !isClosing(ctx, tile) && !isIn(mind.looked, tile);
  const index = randomIndex(ctx, reach, isNew);
  if (index < 0) mind.looked = [];
  return walkTo(ctx, reach, index);
}

/** With nothing else to do: wander, rest or look about, as the mood takes them. */
export function passTime(ctx: Context): Decision {
  // Looking around took no time. Without this they could do it forever.
  if (ctx.mind.lookedAroundAt === ctx.view.time) return act(ctx, REST);
  const mood = nextInt(ctx.rng, 100);
  if (mood < ctx.temper.wanderPercent) {
    const away = wander(ctx, CONFIG.npc.wanderSteps);
    if (away) return away;
  }
  if (mood % 2 !== 0) return act(ctx, REST);
  return lookAbout(ctx);
}

/** Keep an eye out for hidden sites. */
function lookAbout(ctx: Context): Decision {
  if (ctx.view.scene) return goOut(ctx);
  ctx.mind.lookedAroundAt = ctx.view.time;
  return act(ctx, { type: 'scan' });
}
