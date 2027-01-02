import { clockAt } from '../clock.ts';
import { CONFIG } from '../config.ts';
import {
  foodOf,
  fromBadBlood,
  fromFamily,
  fromFeelings,
  fromPressure,
  isAsleep,
  isHungry,
  type Npc,
  npcOf,
} from '../factors.ts';
import { feelingToward, recentDeath, suspects } from '../feelings.ts';
import { companionsInSight, companionsOf, record, separate, tellPlayer, updateMind } from '../groups.ts';
import { because, type Factor, fromTraits, judge, sumOf, type Verdict } from '../judge.ts';
import { fromGoal, targetOf } from '../own-goals.ts';
import { qualityOf } from '../qualities.ts';
import { rethinkGoal, undergo } from '../lives.ts';
import { distance } from '../map.ts';
import type { Concern, Contestant, ContestantId, DraftState, Reason, SocialKind } from '../types.ts';
import { takeFood } from './food.ts';
import { fromTimidity } from './joining.ts';

const RULES = CONFIG.social;

/** Whether to stay with the group. Below zero they are unhappy, and far below they want to leave. */
export function weighStaying(me: Npc, others: readonly Contestant[], now: number): Verdict {
  const { mind } = me;
  const rules = RULES.stay;
  const factors: Factor[] = [
    { points: rules.usedToCompany, reason: because('used-to-company') },
    ...fromFeelings(me, others, now),
    ...fromGoal(mind, 'stay', others.map(({ id }) => id)),
    ...fromFamily(me, others),
    ...fromTraits(mind, rules),
    fromTimidity(mind, rules.timidPercent),
    fromPressure(me, now),
    ...fromBadBlood(me, others, 'stay'),
  ];
  if (foodOf(me) === 0 && isHungry(me, now) && others.every((other) => foodOf(other) === 0)) {
    factors.push({ points: rules.hungry, reason: { type: 'need', need: 'hungry' } });
  }
  factors.push(...fromSlowness(me, others), ...fromTemptation(me, others, now));
  const loss = recentDeath(mind, now);
  if (loss?.who != null) {
    factors.push({
      points: sumOf(fromTraits(mind, rules.death)),
      reason: { type: 'memory', memory: 'death', of: loss.who, time: loss.time },
    });
  }
  if (mind.clash) {
    const points = rules.clash.base + sumOf(fromTraits(mind, rules.clash));
    factors.push({ points, reason: because(mind.clash, targetOf(mind)) });
  }
  return judge(factors);
}

/** The wounded hold the others up. */
function fromSlowness({ mind }: Npc, others: readonly Contestant[]): Factor[] {
  const { slowedDown } = RULES.stay;
  const points = Math.min(0, slowedDown.base + sumOf(fromTraits(mind, slowedDown))) / others.length;
  return others
    .filter((other) => isSlow(other) && other.id !== targetOf(mind))
    .map(({ id }) => ({ points, reason: because('slowed-down', id) }));
}

function fromTemptation(me: Npc, others: readonly Contestant[], now: number): Factor[] {
  const { temptation, temptingItems } = RULES.stay;
  const [richest] = [...others].sort((a, b) => foodOf(b) - foodOf(a));
  if (!richest) return [];
  const surplus = foodOf(richest) - foodOf(me);
  if (surplus <= 0 || !wouldSteal(me, others, now)) return [];
  return [{ points: temptation * Math.min(surplus, temptingItems), reason: because('has-more-food', richest.id) }];
}

const isSlow = ({ health, maxHealth }: Contestant): boolean =>
  health * 100 < maxHealth * RULES.slowBelowHealthPercent;

/** Easily tempted and selfish enough, not one for fairness, and not too fond of any of them. */
function wouldSteal({ mind }: Npc, others: readonly Contestant[], now: number): boolean {
  const { fromTemptation, belowEmpathy, belowAffection } = RULES.steal;
  return (
    qualityOf(mind, 'temptation') >= fromTemptation &&
    qualityOf(mind, 'empathy') < belowEmpathy &&
    mind.value !== 'fairness' &&
    others.every(({ id }) => feelingToward(mind, id, now).affection < belowAffection)
  );
}

type Departure = 'parted' | 'slipped-away' | 'stole-food';

/** Whether they say so to the others, and whether they mean to rob them. */
export function wayToLeave(
  me: Npc,
  others: readonly Contestant[],
  now: number,
): { type: Departure; reasons: Reason[] } {
  const { mind } = me;
  const { openFromHonesty, slipAwayFromFear } = RULES;
  const feelings = others.map(({ id }) => ({ id, ...feelingToward(mind, id, now) }));
  if (wouldSteal(me, others, now)) return { type: 'stole-food', reasons: [{ type: 'trait', trait: 'temptation', isHigh: true }] };
  if (qualityOf(mind, 'honesty') < openFromHonesty) return { type: 'slipped-away', reasons: [{ type: 'trait', trait: 'honesty', isHigh: false }] };
  const feared = feelings.find(({ fear }) => fear >= slipAwayFromFear);
  if (!feared) return { type: 'parted', reasons: [] };
  const reason: Reason = { type: 'feeling', feeling: 'fear', isHigh: true, toward: feared.id };
  return { type: 'slipped-away', reasons: [reason] };
}

/** Leave the group, if they are in one. */
export function leave(
  draft: DraftState,
  id: ContestantId,
  how: Departure,
  reasons: readonly Reason[],
  victim?: ContestantId,
): void {
  const others = companionsOf(draft, id);
  if (others.length === 0) return;
  const ids = others.map((other) => other.id);
  tellPlayer(draft, id, how === 'stole-food' && victim !== draft.playerId ? 'slipped-away' : how, ids, reasons[0]);
  separate(draft, id, others.filter(isAsleep).map((other) => other.id));
  record(draft, id, how, victim === undefined ? ids : [victim], reasons);
  if (victim !== undefined) takeFood(draft, id, victim);
  for (const other of ids) {
    const isRobbed = other === victim;
    const kind: SocialKind = how === 'stole-food' && !isRobbed ? 'slipped-away' : how;
    undergo(draft, other, kind, id);
    if (npcOf(draft, other)) rethinkGoal(draft, other, kind, id);
  }
  // Off in some direction of their own.
  updateMind(draft, id, (mind) => ({
    ...mind,
    plan: null,
    clash: null,
    route: '',
    hasScattered: false,
    companionSeenAt: null,
  }));
}

/** Slip away if the moment has come. True if they are gone. */
export function carryOutPlan(draft: DraftState, id: ContestantId): boolean {
  const me = draft.contestants[id] as Npc;
  const { plan } = me.mind;
  const others = companionsInSight(draft, id);
  if (!plan || !others.every(isAsleep)) return false;
  const reach = (other: Contestant) => distance(other.position, me.position);
  const [victim] = others
    .filter((other) => foodOf(other) > 0)
    .sort((a, b) => reach(a) - reach(b) || a.id - b.id);
  // `decide` takes them there first.
  if (plan.type === 'stole-food' && victim && reach(victim) > CONFIG.contact.distance) return false;
  if (plan.type === 'slipped-away' || !victim) {
    leave(draft, id, 'slipped-away', plan.reasons);
    return true;
  }
  leave(draft, id, 'stole-food', plan.reasons, victim.id);
  return true;
}

/** Weigh the group again if there is a new reason to, at most once a day for each kind. */
export function thinkAgain(draft: DraftState, id: ContestantId): void {
  const { day } = clockAt(draft.time);
  const isNewDay = (draft.contestants[id] as Npc).mind.weighed['new-day'] !== day;
  if (isNewDay && day > 1) {
    for (const { id: other } of companionsInSight(draft, id)) {
      undergo(draft, id, 'stood-by', other);
    }
  }
  const me = draft.contestants[id] as Npc;
  const { mind } = me;
  const others = companionsOf(draft, id);
  const fresh = concernsOf(me, others, draft.time).filter((concern) => mind.weighed[concern] !== day);
  // Someone who means to kill a companion does not leave before that.
  if (fresh.length === 0 || mind.plot) return;

  const verdict = weighStaying(me, others, draft.time);
  const weighed = { ...mind.weighed, ...Object.fromEntries(fresh.map((concern) => [concern, day])) };
  updateMind(draft, id, (current) => ({ ...current, weighed, clash: null, plan: null }));
  const ids = others.map((other) => other.id);
  if (verdict.isYes) {
    record(draft, id, 'stayed', ids, verdict.reasons);
  } else if (verdict.score >= RULES.argueFrom) {
    record(draft, id, 'argued', ids, verdict.reasons);
    tellPlayer(draft, id, 'argued', ids, verdict.reasons[0]);
    for (const other of ids) {
      undergo(draft, other, 'argued', id);
    }
  } else {
    decideToLeave(draft, me, others, verdict.reasons);
  }
}

function concernsOf(me: Npc, others: readonly Contestant[], now: number): Concern[] {
  const { mind } = me;
  const concerns: Record<Concern, boolean> = {
    'new-day': clockAt(now).day > 1,
    'food-short': foodOf(me) === 0 && isHungry(me, now),
    'slowed-down': others.some(isSlow),
    clash: mind.clash !== null,
    death: recentDeath(mind, now) !== undefined,
    suspicion: others.some((other) => suspects(mind, other.id)),
  };
  return (Object.keys(concerns) as Concern[]).filter((concern) => concerns[concern]);
}

/** Say so and go at once, or plan to do it in secret. */
function decideToLeave(draft: DraftState, me: Npc, others: readonly Contestant[], why: readonly Reason[]): void {
  const how = wayToLeave(me, others, draft.time);
  const reasons = [...why, ...how.reasons];
  if (how.type === 'parted') return leave(draft, me.id, 'parted', reasons);
  record(draft, me.id, 'planned-to-leave', others.map(({ id }) => id), reasons);
  const plan = { type: how.type, reasons };
  updateMind(draft, me.id, (current) => ({ ...current, plan }));
}
