import { CONFIG } from './config.ts';
import { fromFeelings, fromPressure, type Npc } from './factors.ts';
import { isFondOf } from './feelings.ts';
import { getAway, takeMatesAlong } from './getaway.ts';
import { record } from './groups.ts';
import { because, fromTrait, judge, type Factor, type Verdict } from './judge.ts';
import { refusesToKill } from './qualities.ts';
import type { Contestant, ContestantId, DecisionKind, DraftState, Reason, Startled } from './types.ts';
import { advantageOver, bestWeapon, situation, weaponSeenOn, within } from './violence.ts';

/** What someone does when they are spoken to by a person they had not noticed. */

const RULES = CONFIG.encounters.alarm;

export interface Approach {
  by: Contestant;
  how: 'startled' | 'startled-close-by';
  wasAsleep: boolean;
  /** `by` has a partner or relative of theirs along, so nobody raises a weapon. */
  isWithKin: boolean;
}

export interface Reaction {
  reaction: Startled;
  reasons: readonly Reason[];
}

const FRIENDLY: ReadonlySet<string> = new Set(['family', 'partner', 'friend']);
const isFriendly = (me: Npc, id: ContestantId, now: number): boolean =>
  me.ties.some((tie) => tie.with === id && FRIENDLY.has(tie.kind)) || isFondOf(me.mind, id, now);

export function weighReaction(me: Npc, approach: Approach, now: number): Reaction {
  if (me.isKiller) return { reaction: 'raises-weapon', reasons: [because('out-to-kill', me.id)] };
  const alarm = weighAlarm(me, approach, now);
  if (!alarm.isYes) return { reaction: 'calms-down', reasons: alarm.reasons };
  const stand = weighRaising(me, approach, now);
  if (stand?.isYes) return { reaction: 'raises-weapon', reasons: stand.reasons };
  return { reaction: alarm.score >= RULES.runsFrom ? 'runs' : 'backs-off', reasons: alarm.reasons };
}

function weighAlarm(me: Npc, { by, how, wasAsleep }: Approach, now: number): Verdict {
  const { mind } = me;
  // Whatever makes people take to each other keeps them calm here.
  const calming = [...fromFeelings(me, [by], now), fromPressure(me, now)];
  return judge([
    situation(RULES[how], how, by.id),
    ...calming.map(({ points, reason }): Factor => ({ points: -points, reason })),
    fromTrait(mind, 'calm', RULES.calmPercent),
    fromTrait(mind, 'trusting', RULES.trustingPercent),
    ...(wasAsleep ? [situation(RULES.asleep, 'asleep', me.id)] : []),
    ...(weaponSeenOn(me, by) === null ? [] : [situation(RULES.armed, 'armed', by.id)]),
    ...(by.isKiller ? [situation(CONFIG.killers.alarm, 'known-killer', by.id)] : []),
    ...(isFriendly(me, by.id, now) ? [situation(RULES.familiar, 'familiar-face', by.id)] : []),
  ]);
}

/** Null if it is out of the question. */
function weighRaising(me: Npc, { by, isWithKin }: Approach, now: number): Verdict | null {
  const { reluctance, boldPercent, perDoubling, mostFromStrength } = RULES.raise;
  const isPeaceful = isWithKin || isFriendly(me, by.id, now) || refusesToKill(me.mind);
  if (isPeaceful || bestWeapon(me) === null) return null;
  const edge = within(perDoubling * advantageOver(me, by), mostFromStrength);
  return judge([
    situation(reluctance, 'startled', by.id),
    fromTrait(me.mind, 'bold', boldPercent),
    situation(edge, edge > 0 ? 'easy-target' : 'outmatched', by.id),
  ]);
}

const REACTIONS = {
  'calms-down': 'calmed-down',
  'backs-off': 'backed-off',
  runs: 'took-fright',
  'raises-weapon': 'raised-weapon',
} as const satisfies Record<Startled, DecisionKind>;

export function runFrom(draft: DraftState, id: ContestantId, from: ContestantId): void {
  getAway(draft, id, from, 'flee');
  takeMatesAlong(draft, id);
}

export const recordReaction = (draft: DraftState, id: ContestantId, by: ContestantId, { reaction, reasons }: Reaction): void =>
  record(draft, id, REACTIONS[reaction], [by], reasons);
