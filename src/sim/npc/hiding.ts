import { CONFIG } from '../config.ts';
import { feelingToward, firstFeeling, scariestMemory, worstMemory } from '../feelings.ts';
import { because } from '../judge.ts';
import { goalReason, isForHome, targetOf, wants } from '../own-goals.ts';
import { qualityOf } from '../qualities.ts';
import { isLarge } from '../large-places.ts';
import { distance, siteAt, terrainAt } from '../map.ts';
import { nearest } from '../paths.ts';
import type { Position, Reason, VisibleSite } from '../types.ts';
import { act, isClosing, REST, type Context, type Decision } from './context.ts';
import { lookAround, randomIndex, walkTo } from './travel.ts';
import type { Sighting } from './view.ts';

const { unwelcomeBelow, unwelcomeFromFear } = CONFIG.npc;

/** Get away from those they would rather not meet. */
export function avoidOthers(ctx: Context): Decision | null {
  const unwelcome = ctx.view.nearby.filter((one) => isUnwelcome(ctx, one));
  if (unwelcome.length === 0) return null;
  const reach = lookAround(ctx, CONFIG.npc.avoidSteps);
  const away = randomIndex(
    ctx,
    reach,
    (tile) =>
      !isClosing(ctx, tile) &&
      unwelcome.every(({ position }) => distance(tile, position) > CONFIG.contact.endDistance),
  );
  const apart = walkTo(ctx, reach, away);
  if (apart) {
    const [first] = unwelcome as [Sighting];
    ctx.mind.deed ??= { type: 'hid', who: first.id, reasons: whyAvoid(ctx, first) };
  }
  return apart;
}

function isUnwelcome({ view, mind, temper, isReckless, isSeeking, isRecoveringFirst }: Context, { id, isDangerous }: Sighting): boolean {
  // Someone with a score to settle is not the one to give way.
  if (wants(mind, 'kill') && targetOf(mind) === id && !isRecoveringFirst) return false;
  if (view.me.isKiller || isDangerous) return isDangerous;
  const { affection, fear } = feelingToward(mind, id, view.time);
  const isStranger = !view.me.ties.some((tie) => tie.with === id);
  const isWary = wants(mind, 'stop-killing') || isForHome(mind);
  const keepsAway = temper.avoidsStrangers || (isWary && !isReckless && !isSeeking);
  return affection <= unwelcomeBelow || fear >= unwelcomeFromFear || (isStranger && keepsAway);
}

function whyAvoid({ view, mind }: Context, { id, isDangerous }: Sighting): Reason[] {
  const { time, me } = view;
  if (isDangerous) return [because(me.isKiller ? 'outmatched' : 'known-killer', id)];
  const { goal } = mind;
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
  if (goal && (wants(mind, 'stop-killing') || isForHome(mind))) reasons.push(goalReason(goal));
  if (qualityOf(mind, 'aggression') < 50) reasons.push({ type: 'trait', trait: 'aggression', isHigh: false });
  return [...reasons, { type: 'situation', situation: 'stranger', about: id }];
}

/** Stay out of sight, in a building if there is one in reach, or else among trees. */
export function hide(ctx: Context): Decision {
  const { me, map, sites, scene } = ctx.view;
  const lot = (tile: Position) => siteAt(sites, tile)?.kind === 'lot';
  const isLargeSite = (site: VisibleSite | null) => site !== null && isLarge(site.kind);
  const forest = (tile: Position) => terrainAt(map, tile) === 'forest' && !isLargeSite(siteAt(sites, tile));
  if (scene && (lot(me.position) || forest(me.position))) {
    ctx.mind.deed = { type: 'holed-up' };
    return act(ctx, REST);
  }
  const reach = lookAround(ctx, ctx.foodSteps);
  for (const isCover of [lot, forest]) {
    const index = nearest(reach, (tile) => !isClosing(ctx, tile) && isCover(tile));
    if (index === 0) return act(ctx, { type: 'enter' });
    const there = walkTo(ctx, reach, index);
    if (there) return there;
  }
  return act(ctx, REST);
}
