import { CONFIG } from '../config.ts';
import { THINGS } from '../furniture.ts';
import { distance, siteAt, terrainAt } from '../map.ts';
import { nearest, type Reach } from '../paths.ts';
import { isOpenGround } from '../places.ts';
import { nextInt } from '../rng.ts';
import type { Position, Scene } from '../types.ts';
import { act, isClosing, type Context, type Decision } from './context.ts';
import { remember } from './mind.ts';
import { goOut, lookAround, walkTo, wander } from './travel.ts';

/** Has enough food. With company, that means enough for whoever has none as well. */
export function isFed({ view, food, foodWanted }: Context): boolean {
  const { companions } = view;
  const forOthers = companions.length > 0 ? CONFIG.npc.foodForCompany : 0;
  return food >= foodWanted + forOthers + companions.filter(({ hasFood }) => !hasFood).length;
}

/** Search here or nearby until they have enough. */
export function findFood(ctx: Context): Decision | null {
  if (isFed(ctx)) return null;
  const { me, map, sites, scene } = ctx.view;
  const here = workHere(ctx);
  if (here) return here;
  const reach = lookAround(ctx, ctx.foodSteps);
  const wanted = nearest(reach, (tile) => !isClosing(ctx, tile) && hasWork(ctx, tile));
  const there = walkTo(ctx, reach, wanted);
  if (there) return there;
  // Fields have less to offer, but are better than nothing.
  const isOpenField = terrainAt(map, me.position) === 'field' && !siteAt(sites, me.position);
  if (!scene && isOpenField && !isPickedOver(ctx, me.position)) return goSearching(ctx);
  // Nothing left around here, so try somewhere else.
  return ctx.food === 0 ? wander(ctx, CONFIG.npc.wanderSteps) : null;
}

/** Whether there may be something to find on a tile, as far as this NPC knows. */
export function hasWork(ctx: Context, tile: Position): boolean {
  const { view, mind, leader } = ctx;
  const { me, map, sites, scene } = view;
  const site = siteAt(sites, tile);
  // The hospital has no food, so without a leader inside it takes a reason of its own to go there.
  const isWithLeader = leader !== undefined && leader.isInside && distance(leader.position, tile) === 0;
  if (site?.kind === 'hospital' && !isWithLeader) return false;
  if (site) return site.kind !== 'base' && !mind.finishedSites.includes(site.id);
  // They only bother with fields once they are already searching one.
  const isHere = scene !== null && distance(tile, me.position) === 0;
  const terrain = terrainAt(map, tile);
  return (terrain === 'forest' || (terrain === 'field' && isHere)) && !isPickedOver(ctx, tile);
}

function isPickedOver({ mind }: Context, tile: Position): boolean {
  return mind.foraged.some(({ position, range }) => distance(position, tile) <= range);
}

export function workHere(ctx: Context): Decision | null {
  const { me, scene } = ctx.view;
  if (!hasWork(ctx, me.position)) return null;
  return scene ? searchOn(ctx, scene) : goSearching(ctx);
}

export function goSearching(ctx: Context): Decision {
  ctx.mind.finishedRooms = [];
  return act(ctx, { type: 'enter' });
}

/** Go through what nobody has opened, room by room. Null once there is nothing left to try. */
function searchOn(ctx: Context, here: Scene): Decision | null {
  const { view, mind } = ctx;
  const { me, sites, companions } = view;
  const { place, room, doors } = here;
  const site = siteAt(sites, me.position);
  // They came here for wild food, and have just noticed that there is more to it.
  if (site && isOpenGround(place)) return goOut(ctx);

  const pick = unopenedIn(ctx, here);
  if (pick !== null) return act(ctx, { type: 'inspect', thing: pick });

  mind.finishedRooms = [...mind.finishedRooms, room];
  const onward = doors.find((door) => !mind.finishedRooms.includes(door));
  // There may be more on the way back to the entrance, so go there before giving up.
  const next = onward ?? view.wayBack[0];
  if (next !== undefined) return act(ctx, { type: 'go', room: next });
  if (site) mind.finishedSites = [...mind.finishedSites, site.id];
  else mind.foraged = remember(mind, me.position, CONFIG.forage.spotRange, companions.length);
  return null;
}

/** Something in the room that may be worth a look, or null. Draws on `rng` if there is any. */
export function unopenedIn({ rng }: Context, { things }: Scene): number | null {
  const promising = things.filter(({ kind, isOpened }) => !isOpened && THINGS[kind].suits.length > 0);
  return promising[promising.length > 0 ? nextInt(rng, promising.length) : 0]?.id ?? null;
}

/**
 * Search on their own for a while, out of the others' way and no further from the leader than
 * they would wait for, or than they already are. `most` is for those who keep closer.
 */
export function forageNear(ctx: Context, leader: Position, most: number = CONFIG.social.waitBeyond): Decision | null {
  const { me, scene, companions } = ctx.view;
  const isFree = (tile: Position) =>
    companions.every(({ position }) => distance(tile, position) > CONFIG.forage.spotRange);
  if (scene || (hasWork(ctx, me.position) && isFree(me.position))) {
    const here = workHere(ctx);
    if (here) return here;
  }
  const furthest = Math.max(most, distance(me.position, leader));
  const reach = lookAround(ctx, ctx.foodSteps);
  // Only where they can walk back from, and not just as the crow flies.
  let around: Reach | null = null;
  const hasWayBack = (tile: Position) => {
    around ??= lookAround(ctx, CONFIG.social.forageSteps, leader);
    return around.includes(tile);
  };
  const isGood = (tile: Position) =>
    distance(tile, leader) <= furthest &&
    !isClosing(ctx, tile) &&
    hasWork(ctx, tile) &&
    isFree(tile) &&
    hasWayBack(tile);
  return walkTo(ctx, reach, nearest(reach, isGood));
}
