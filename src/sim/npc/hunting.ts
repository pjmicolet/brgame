import { CONFIG } from '../config.ts';
import { distance, quadrantAt, siteAt } from '../map.ts';
import { nearest } from '../paths.ts';
import type { Bearing, Position, Revenge } from '../types.ts';
import { act, isClosing, type Context, type Decision } from './context.ts';
import { goSearching, hasWork, workHere } from './searching.ts';
import { isIn } from './tiles.ts';
import { EVERYWHERE, lookAround, randomIndex, walkTo } from './travel.ts';

const HUNT = CONFIG.revenge;

/** Arm themselves and go after someone, once they are fit to. */
export function takeRevenge(ctx: Context): Decision | null {
  const { revenge, isRecoveringFirst } = ctx;
  if (revenge === null || isRecoveringFirst) return null;
  return revenge.stage === 'arming' ? lookForWeapon(ctx) : hunt(ctx);
}

/** Look for a weapon in the places where there may be one. Null once there is none left around here. */
function lookForWeapon(ctx: Context): Decision | null {
  const { mind } = ctx;
  const { me, time, sites } = ctx.view;
  const mayHaveArms = (tile: Position) => {
    const site = siteAt(sites, tile);
    return (site?.kind === 'lot' || site?.kind === 'cache') && hasWork(ctx, tile);
  };
  if (mayHaveArms(me.position)) {
    const here = workHere(ctx);
    if (here) return here;
  }
  const reach = lookAround(ctx, HUNT.armSteps);
  const there = walkTo(ctx, reach, nearest(reach, (tile) => !isClosing(ctx, tile) && mayHaveArms(tile)));
  if (!there && mind.revenge) mind.revenge = { ...mind.revenge, armUntil: time };
  return there;
}

/** Go after someone, by which way they are if they are far off, and else by where they were seen. */
function hunt(ctx: Context): Decision | null {
  const { mind } = ctx;
  const { me } = ctx.view;
  const { heading, lead } = mind.revenge as Revenge;
  if (heading !== null) return headFor(ctx, heading) ?? goThrough(ctx);
  if (lead && !lead.isChecked) {
    const inside = distance(me.position, lead.position) === 0 ? lookInside(ctx) : null;
    if (inside) return inside;
    const reach = lookAround(ctx, HUNT.leadSteps);
    const index = nearest(reach, (tile) => !isClosing(ctx, tile) && distance(tile, lead.position) === 0);
    const there = index > 0 ? walkTo(ctx, reach, index) : null;
    if (there) return there;
    // Either they are here and there is nobody, or there is no way.
    mind.revenge = { ...(mind.revenge as Revenge), lead: { ...lead, isChecked: true } };
  }
  return goThrough(ctx);
}

/** Get as far as possible in a direction, going round what is in the way. */
function headFor(ctx: Context, heading: Bearing): Decision | null {
  const { me } = ctx.view;
  const { x, y } = me.position;
  const ahead = (tile: Position) => progress(me.position, tile, heading);
  const aside = (tile: Position) => Math.abs(heading === 'north' || heading === 'south' ? tile.x - x : tile.y - y);
  const near = lookAround(ctx, HUNT.strideSteps);
  let [best, most] = [-1, HUNT.strideSteps / 4];
  for (let i = 0; i < near.size; i++) {
    const tile = near.tile(i);
    const gain = ahead(tile) - aside(tile) / 3;
    if (gain > most && !isClosing(ctx, tile)) [best, most] = [i, gain];
  }
  if (best >= 0) return walkTo(ctx, near, best);
  const far = lookAround(ctx, EVERYWHERE);
  return walkTo(ctx, far, nearest(far, (tile) => ahead(tile) >= HUNT.aroundTiles && !isClosing(ctx, tile)));
}

/** How far one gets from one place to another in a direction. */
function progress(from: Position, to: Position, heading: Bearing): number {
  return { north: from.y - to.y, east: to.x - from.x, south: to.y - from.y, west: from.x - to.x }[heading];
}

/** Look around this area, inside its buildings as well, and then go on to the next one. */
function goThrough(ctx: Context): Decision | null {
  const inside = lookInside(ctx);
  if (inside) return inside;
  const { mind } = ctx;
  const { me, sites } = ctx.view;
  const { areas, spots } = mind.revenge as Revenge;
  const here = quadrantAt(me.position);
  const isHere = (tile: Position) => distance(quadrantAt(tile), here) === 0;
  const reach = lookAround(ctx, HUNT.searchSteps);
  const note = (index: number): Decision | null => {
    if (index < 0) return null;
    const spots = [...(mind.revenge as Revenge).spots, reach.tile(index)].slice(-HUNT.spotsRemembered);
    mind.revenge = { ...(mind.revenge as Revenge), spots };
    return walkTo(ctx, reach, index);
  };
  if (!isIn(areas, me.position) && !isClosing(ctx, me.position)) {
    const building = nearest(reach, (tile) => isHere(tile) && isUnseenBuilding(ctx, tile));
    const inTheOpen = spots.filter((spot) => isHere(spot) && siteAt(sites, spot)?.kind !== 'lot').length;
    const isFresh = (tile: Position) => isHere(tile) && spots.every((spot) => distance(spot, tile) > HUNT.spotRange);
    const next = building >= 0 ? walkTo(ctx, reach, building) : inTheOpen < HUNT.spotsPerArea ? note(randomIndex(ctx, reach, isFresh)) : null;
    if (next) return next;
    mind.revenge = { ...(mind.revenge as Revenge), areas: [...areas, here].slice(-HUNT.areasRemembered) };
  }
  const seen = (mind.revenge as Revenge).areas;
  const isNew = (tile: Position) => !isHere(tile) && !isClosing(ctx, tile) && !isIn(seen, tile);
  // The other was that way when last they knew, so that comes first.
  const { cameBy } = mind.revenge as Revenge;
  const isAhead = (tile: Position) => cameBy !== null && progress(here, quadrantAt(tile), cameBy) > 0;
  const further = cameBy === null ? -1 : randomIndex(ctx, reach, (tile) => isNew(tile) && isAhead(tile));
  const onward = further >= 0 ? further : randomIndex(ctx, reach, isNew);
  if (onward >= 0) return note(onward);
  // They have been everywhere around here, so they start over with those they went through first.
  mind.revenge = { ...(mind.revenge as Revenge), areas: seen.slice(Math.ceil(seen.length / 2)), spots: [] };
  return note(randomIndex(ctx, reach, (tile) => !isHere(tile) && !isClosing(ctx, tile)));
}

function isUnseenBuilding(ctx: Context, tile: Position): boolean {
  const { spots, lead } = ctx.mind.revenge as Revenge;
  const kind = siteAt(ctx.view.sites, tile)?.kind;
  // The hospital is only worth it if the other was seen there.
  const isPromising = kind === 'lot' || (kind === 'hospital' && lead !== null && distance(lead.position, tile) === 0);
  return isPromising && !isClosing(ctx, tile) && spots.every((spot) => distance(spot, tile) > 0);
}

/** Go through the rooms of the building they are at, once. Null if there is none, or they are done with it. */
function lookInside(ctx: Context): Decision | null {
  const { mind } = ctx;
  const { me, scene, wayBack } = ctx.view;
  if (!isUnseenBuilding(ctx, me.position)) return null;
  if (!scene) return goSearching(ctx);
  mind.finishedRooms = [...mind.finishedRooms, scene.room];
  const next = scene.doors.find((door) => !mind.finishedRooms.includes(door)) ?? wayBack[0];
  if (next !== undefined) return act(ctx, { type: 'go', room: next });
  mind.revenge = { ...(mind.revenge as Revenge), spots: [...(mind.revenge as Revenge).spots, me.position].slice(-HUNT.spotsRemembered) };
  return null;
}
