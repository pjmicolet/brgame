import { clockAt } from '../clock.ts';
import { CONFIG } from '../config.ts';
import { areKin, foodOf, fromBadBlood, fromFamily, fromFeelings, fromGoal, fromPressure, type Npc } from '../factors.ts';
import { companionsInSight, record, unite, updateMind } from '../groups.ts';
import { because, type Factor, fromTrait, judge, type Verdict } from '../judge.ts';
import { qualityOf } from '../qualities.ts';
import type { Contestant, ContestantId, DraftState, GameState, Mind, Reason } from '../types.ts';
import { refusal } from '../violence.ts';

const RULES = CONFIG.social;

/** Whether to travel with these people. `more` is what else they have to go by. */
export function weighJoining(me: Npc, others: readonly Contestant[], now: number, more: readonly Factor[] = []): Verdict {
  if (me.isKiller) return refusal(because('out-to-kill', me.id));
  const killer = others.find(({ isKiller }) => isKiller);
  if (killer) return refusal(because('known-killer', killer.id));
  const { stranger, familiar, trustingPercent, timidPercent, noFood } = RULES.join;
  const { outlook } = me.mind;
  const strangers = others.filter(({ id }) => !me.ties.some((tie) => tie.with === id));
  return judge([
    ...more,
    ...fromFeelings(me, others, now),
    fromGoal(me, others, 'join'),
    ...fromFamily(me, others),
    fromTrait(me.mind, 'trusting', trustingPercent),
    fromTimidity(me.mind, timidPercent),
    fromPressure(me, now),
    ...fromBadBlood(me, others, 'join'),
    { points: RULES.outlook[outlook].join, reason: { type: 'outlook', outlook } },
    ...(strangers.length > 0
      ? [{ points: stranger, reason: because('stranger', strangers[0]?.id ?? null) }]
      : [{ points: familiar, reason: because('familiar-face', others[0]?.id ?? null) }]),
    ...(foodOf(me) === 0 ? [{ points: noFood, reason: { type: 'need', need: 'no-food' } } as const] : []),
  ]);
}

/** Being on their own frightens the timid. */
export function fromTimidity(mind: Mind, percent: number): Factor {
  const points = (Math.max(0, 50 - qualityOf(mind, 'bold')) * percent) / 100;
  return { points, reason: { type: 'trait', trait: 'bold', isHigh: false } };
}

/** Whether someone wants to be found by a person who is looking for them. */
export function weighBeingFound(me: Npc, seeker: Contestant, now: number): Verdict {
  const { familiar, score, protect } = CONFIG.goals.beFound;
  const { goal } = me.mind;
  const isAbout = goal.target === seeker.id && (goal.kind === 'score' || goal.kind === 'protect');
  return judge([
    { points: familiar, reason: because('looked-for', seeker.id) },
    ...fromFeelings(me, [seeker], now),
    ...fromFamily(me, [seeker]),
    ...fromBadBlood(me, [seeker], 'stay'),
    ...(isAbout ? [{ points: goal.kind === 'score' ? score : protect, reason: { type: 'goal', goal: goal.kind, target: seeker.id } } as const] : []),
  ]);
}

/** Make one group of two parties, none of whose members is in another. Each has their reasons. */
export function joinUp(
  draft: DraftState,
  mine: readonly ContestantId[],
  theirs: readonly ContestantId[],
  reasons: ReadonlyMap<ContestantId, readonly Reason[]>,
): void {
  const all = [...mine, ...theirs];
  unite(draft, all);
  if (all.includes(draft.playerId) && draft.contestants[draft.playerId]?.mind === null) learnNames(draft, all);
  for (const [member, why] of reasons) {
    record(draft, member, 'joined', theirs.includes(member) ? mine : theirs, why);
  }
  for (const member of all) {
    // They have only just made up their minds, so nothing about today makes them think again.
    const { day } = clockAt(draft.time);
    const weighed = { 'new-day': day, 'food-short': day, 'slowed-down': day, death: day };
    updateMind(draft, member, (mind) => ({ ...mind, route: '', hasScattered: true, weighed }));
  }
}

/** Whoever travels with the player has given their name. */
function learnNames(draft: DraftState, ids: readonly ContestantId[]): void {
  const { playerId, acquaintances } = draft;
  const isNew = (id: ContestantId) => id !== playerId && !acquaintances.some((known) => known.id === id && known.isNamed);
  const unknown = ids.filter(isNew);
  if (unknown.length === 0) return;
  const others = acquaintances.filter(({ id }) => !unknown.includes(id));
  draft.acquaintances = [...others, ...unknown.map((id) => ({ id, isNamed: true }))];
}

/**
 * Partners or relatives among these two and their companions in sight, one from each side.
 */
export function kinAmong(
  state: GameState,
  id: ContestantId,
  otherId: ContestantId,
): [ContestantId, ContestantId] | null {
  const partyAt = (one: ContestantId) => [
    state.contestants[one] as Contestant,
    ...companionsInSight(state, one),
  ];
  const others = partyAt(otherId);
  for (const mine of partyAt(id)) {
    const theirs = others.find((other) => areKin(mine, other.id));
    if (theirs && mine.mind && theirs.mind) return [mine.id, theirs.id];
  }
  return null;
}

/** Note why someone keeps to themselves, unless it is for the same reason as last time. */
export function keepAway(
  draft: DraftState,
  id: ContestantId,
  other: ContestantId,
  reasons: readonly Reason[],
): void {
  const [main] = reasons;
  if (!main) return;
  const { mind } = draft.contestants[id] as Npc;
  if (mind.keptAwayFor && isSameKind(mind.keptAwayFor, main)) return;
  record(draft, id, 'kept-away', [other], reasons);
  updateMind(draft, id, (current) => ({ ...current, keptAwayFor: main }));
}

/** The same reason, though perhaps about someone else. */
function isSameKind(a: Reason, b: Reason): boolean {
  const kindOf = (reason: Reason) => {
    switch (reason.type) {
      case 'trait':
        return `${reason.trait} ${reason.isHigh}`;
      case 'value':
        return reason.value;
      case 'goal':
        return reason.goal;
      case 'feeling':
        return `${reason.feeling} ${reason.isHigh}`;
      case 'memory':
        return reason.memory;
      case 'need':
        return reason.need;
      case 'outlook':
        return reason.outlook;
      case 'situation':
        return reason.situation;
      case 'refuses-to-kill':
        return reason.type;
    }
  };
  return a.type === b.type && kindOf(a) === kindOf(b);
}
