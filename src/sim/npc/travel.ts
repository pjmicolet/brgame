import { actionCost } from '../actions.ts';
import { CONFIG } from '../config.ts';
import { distance, terrainAt } from '../map.ts';
import { wants } from '../own-goals.ts';
import { directionOf, explore, nearest, type Reach } from '../paths.ts';
import { between } from '../rng.ts';
import type { Action, Position } from '../types.ts';
import { act, isClosing, type Context, type Decision } from './context.ts';
import { isIn, step } from './tiles.ts';

const LEAVE: Action = { type: 'leave' };
export const EVERYWHERE = CONFIG.map.quadrants ** 2 * CONFIG.map.quadrantTiles ** 2;

/** Go outside, or towards the entrance if there is no way out of this room. */
export function goOut(ctx: Context): Decision {
  const { scene, wayBack } = ctx.view;
  const [next] = wayBack;
  return act(ctx, scene?.canLeave || next === undefined ? LEAVE : { type: 'go', room: next });
}

/**
 * Take the next step of the route, or null if there is none or it has become deadly. That means
 * going outside first, if need be.
 */
export function walk(ctx: Context): Decision | null {
  const { view, mind, nextDawn, announced } = ctx;
  const { me, time, zones, scene } = view;
  const direction = directionOf(mind.route.charAt(0));
  if (!direction) return null;
  const next = step(me.position, mind.route.charAt(0));
  const arrival = time + actionCost(me, { type: 'move', direction });
  const deadly = arrival >= nextDawn ? announced : zones.active;
  if (me.collar === 'live' && isIn(deadly, next)) {
    mind.route = '';
    return null;
  }
  if (scene) return goOut(ctx);
  mind.route = mind.route.slice(1);
  return act(ctx, { type: 'move', direction });
}

export function walkTo(ctx: Context, reach: Reach, index: number): Decision | null {
  if (index < 0) return null;
  ctx.mind.route = reach.routeTo(index);
  return walk(ctx);
}

/** Places worth going to: not about to close, and not through a zone that is or will be. */
export function lookAround({ view, mustLeave, announced }: Context, maxSteps: number, from = view.me.position): Reach {
  return explore(view.map, from, [...view.zones.active, ...(mustLeave ? [] : announced)], maxSteps);
}

/**
 * Set off for a random place, about as likely in any direction as there is land that way. Those
 * who want off the island prefer the coast, and those who want answers the edge of the base.
 */
export function wander(ctx: Context, { min, max }: { min: number; max: number }): Decision | null {
  const { map, sites } = ctx.view;
  const wantsAnswers = ctx.mind.goal?.why === 'answers';
  const reach = lookAround(ctx, max);
  const base = sites.find(({ kind }) => kind === 'base');
  const isFar = (tile: Position, steps: number) => steps >= min && !isClosing(ctx, tile);
  const isOfInterest = (tile: Position) =>
    (wants(ctx.mind, 'leave') && !wantsAnswers && terrainAt(map, tile) === 'beach') ||
    (wantsAnswers &&
      base !== undefined &&
      distance(tile, base.position) <= CONFIG.npc.nearBaseTiles);
  const wanted = randomIndex(ctx, reach, (tile, steps) => isFar(tile, steps) && isOfInterest(tile));
  return walkTo(ctx, reach, wanted >= 0 ? wanted : randomIndex(ctx, reach, isFar));
}

/**
 * Take a step towards where a companion is, or null if there is no way. An area that closes at
 * dawn is no obstacle while there is plenty of time to get out again.
 */
export function rejoin(ctx: Context, position: Position): Decision | null {
  const { reach, index } = wayTo(ctx, position);
  return walkTo(ctx, reach, index);
}

export function wayTo(ctx: Context, position: Position): { reach: Reach; index: number } {
  const { view, hoursLeft, pace } = ctx;
  const steps = CONFIG.npc.lookForCompanionSteps;
  const isThere = (tile: Position) => distance(tile, position) === 0;
  const around = lookAround(ctx, steps);
  const index = nearest(around, isThere);
  if (index >= 0 || hoursLeft <= CONFIG.npc.ownWayOutHours * pace) return { reach: around, index };
  const reach = explore(view.map, view.me.position, view.zones.active, steps);
  return { reach, index: nearest(reach, isThere) };
}

/** Draws on `rng` only if there is a tile that fits. */
export function randomIndex({ rng }: Context, reach: Reach, test: (tile: Position, steps: number) => boolean): number {
  const fits: number[] = [];
  for (let i = 0; i < reach.size; i++) if (test(reach.tile(i), reach.steps(i))) fits.push(i);
  return fits.length > 0 ? (fits[between(rng, 0, fits.length - 1)] as number) : -1;
}
