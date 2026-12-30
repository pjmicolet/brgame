import { hoursToTicks } from './clock.ts';
import { isStarving } from './condition.ts';
import { CONFIG } from './config.ts';
import { foodOf, fromPressure, isHungry, type Npc } from './factors.ts';
import { areCompanions } from './groups.ts';
import { asSeenBy } from './gun-looks.ts';
import { fromTrait, judge, type Factor } from './judge.ts';
import { kinAmong } from './social/joining.ts';
import { lookOf, threatShownTo } from './threats.ts';
import type { Contestant, ContestantId, Demand, GameState, Reason } from './types.ts';
import { fromHostility, situation, weaponSeenOn } from './violence.ts';

/** Who threatens whom, and what they demand. */

const RULES = CONFIG.threats.demanding;

export interface ThreatPlan {
  demand: Demand;
  reasons: readonly Reason[];
}

/** Null if they don't threaten this person. */
export function planThreat(state: GameState, me: Npc, other: Contestant): ThreatPlan | null {
  if (hasThreatenedLately(state, me.id, other.id) || isOutmatched(state, me, other)) return null;
  return wouldDemand(state, me, other);
}

/** What they want badly enough from this person to threaten them for it, even if they can't now. */
export function wouldDemand(state: GameState, me: Npc, other: Contestant): ThreatPlan | null {
  if (!isOpenTo(state, me, other)) return null;
  const demand = demandFor(state, me, other);
  if (!demand) return null;
  const { isYes, reasons } = judge(needsAndNature(state, me, other));
  return isYes ? { demand, reasons } : null;
}

function isOpenTo(state: GameState, me: Npc, other: Contestant): boolean {
  if (me.isKiller || other.isKiller || areCompanions(state, me.id, other.id) || kinAmong(state, me.id, other.id)) return false;
  return me.mind.goal.target !== other.id;
}

const hasThreatenedLately = ({ history, time }: GameState, id: ContestantId, other: ContestantId): boolean =>
  history.some((one) =>
    one.type === 'threatened' && one.who === id && one.with.includes(other) && time - one.time < hoursToTicks(RULES.againAfterHours));

/** By what can be seen: they know when their own gun is empty, but count on it looking loaded. */
function isOutmatched(state: GameState, me: Npc, other: Contestant): boolean {
  return lookOf(asSeenBy(other, me)) < RULES.leastLook || threatShownTo(state, other, me) < -RULES.mostOutmatched;
}

const isBadlyArmed = (me: Contestant): boolean => lookOf(me) <= RULES.badlyArmedUpTo;

/** Only what they see, or can expect of someone who has clearly eaten. */
function demandFor({ time }: GameState, me: Npc, other: Contestant): Demand | null {
  if (foodOf(me) === 0 && (foodOf(other) > 0 || !isHungry(other, time))) return 'food';
  const isWorthTaking = weaponSeenOn(me, other) !== null && lookOf(asSeenBy(me, other)) > lookOf(me);
  return isBadlyArmed(me) && isWorthTaking ? 'weapon' : null;
}

function needsAndNature(state: GameState, me: Npc, other: Contestant): Factor[] {
  const { time } = state;
  const { value } = me.mind;
  const { points, reason } = fromPressure(me, time);
  const hunger = (isHungry(me, time) ? RULES.hungry : 0) + (isStarving(me, time) ? RULES.starving : 0);
  return [
    situation(-RULES.reluctance, 'no-harm-in-it', other.id),
    { points: foodOf(me) === 0 ? RULES.noFood : 0, reason: { type: 'need', need: 'no-food' } },
    { points: hunger, reason: { type: 'need', need: 'hungry' } },
    situation(isBadlyArmed(me) ? RULES.badlyArmed : 0, 'badly-armed', me.id),
    { points: (-points * RULES.pressurePercent) / 100, reason },
    fromTrait(me.mind, 'generous', RULES.generousPercent),
    fromTrait(me.mind, 'honest', RULES.honestPercent),
    fromTrait(me.mind, 'bold', RULES.boldPercent),
    { points: RULES.values[value], reason: { type: 'value', value } },
    ...fromHostility(me, other, time),
  ];
}
