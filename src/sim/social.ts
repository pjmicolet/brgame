import { wake } from './actions.ts';
import { firstImpression, drawOwnGoal } from './character.ts';
import { clockAt, hoursToTicks, startOfDay } from './clock.ts';
import { CONFIG } from './config.ts';
import { effectOf, feelingToward, firstFeeling, getToKnow, isFondOf, remember } from './feelings.ts';
import {
  areCompanions,
  companionsInSight,
  companionsOf,
  groupOf,
  partyOf,
  record,
  separate,
  unite,
  updateMind,
} from './groups.ts';
import { distance } from './map.ts';
import { deriveRng, RNG_STREAM } from './rng.ts';
import type {
  Concern,
  Contestant,
  ContestantId,
  DraftState,
  Feeling,
  GameState,
  MemoryKind,
  Mind,
  Reason,
  Situation,
  Trait,
} from './types.ts';

/**
 * How NPCs decide about each other. Every decision adds up points for and against, each with the
 * reason behind it. The heaviest reasons on the winning side are the ones that are recorded, so
 * the record always says what really tipped it.
 */

export interface Factor {
  points: number;
  reason: Reason;
}

export interface Verdict {
  score: number;
  isYes: boolean;
  /** What spoke for the verdict, heaviest first. */
  reasons: readonly Reason[];
}

/** An NPC. The player decides for themselves. */
interface Npc extends Contestant {
  mind: Mind;
}

const RULES = CONFIG.social;

export function judge(factors: readonly Factor[]): Verdict {
  const score = factors.reduce((sum, { points }) => sum + points, 0);
  const isYes = score >= 0;
  return { score, isYes, reasons: reasonsFor(factors, isYes) };
}

function reasonsFor(factors: readonly Factor[], isYes: boolean): Reason[] {
  const speaking = factors
    .filter(({ points }) => (isYes ? points > 0 : points < 0))
    .sort((a, b) => Math.abs(b.points) - Math.abs(a.points));
  const heaviest = Math.abs(speaking[0]?.points ?? 0);
  return speaking
    .slice(0, RULES.reasons)
    .filter(({ points }) => Math.abs(points) * 100 >= heaviest * RULES.minorReasonPercent)
    .map(({ reason }) => reason);
}

const npcOf = (state: GameState, id: ContestantId): Npc | null => {
  const contestant = state.contestants[id];
  return contestant?.mind ? (contestant as Npc) : null;
};

const isAsleep = ({ activity }: Contestant): boolean => activity?.action.type === 'sleep';
const foodOf = ({ items }: Contestant): number => items.filter(({ kind }) => kind === 'food').length;

const because = (situation: Situation, about: ContestantId | null = null): Reason =>
  ({ type: 'situation', situation, about });

/** Points for how far a trait is from ordinary: for a high one, or against a low one. */
function fromTrait({ traits }: Mind, trait: Trait, percent: number): Factor {
  const points = ((traits[trait] - 50) * percent) / 100;
  return { points, reason: { type: 'trait', trait, isHigh: traits[trait] >= 50 } };
}

/** Being on their own frightens the timid. */
function fromTimidity({ traits }: Mind, percent: number): Factor {
  const points = (Math.max(0, 50 - traits.bold) * percent) / 100;
  return { points, reason: { type: 'trait', trait: 'bold', isHigh: false } };
}

const inPoints = ({ affection, trust, fear }: Feeling): number => {
  const percent = RULES.feelingPercent;
  return (affection * percent.affection + trust * percent.trust + fear * percent.fear) / 100;
};

/** What someone feels about others and remembers of them, as an average over all of them. */
function fromFeelings({ mind }: Npc, others: readonly Contestant[], now: number): Factor[] {
  const { feelingPercent, fairnessPercent } = RULES;
  return others.flatMap(({ id }): Factor[] => {
    const first = firstFeeling(mind, id);
    const feelings = (['affection', 'trust', 'fear'] as const).map((feeling): Factor => ({
      points: (first[feeling] * feelingPercent[feeling]) / 100 / others.length,
      reason: { type: 'feeling', feeling, isHigh: first[feeling] > 0, toward: id },
    }));
    const memories = mind.memories
      .filter(({ who, kind }) => who === id && kind !== 'death')
      .map((memory): Factor => {
        const isUnfair = memory.kind === 'refused-food' || memory.kind === 'stole-food';
        const percent = mind.value === 'fairness' && isUnfair ? fairnessPercent : 100;
        return {
          points: (inPoints(effectOf(memory, now)) * percent) / 100 / others.length,
          reason: { type: 'memory', memory: memory.kind, of: id, time: memory.time },
        };
      });
    return [...feelings, ...memories];
  });
}

function fromGoal(
  { mind: { goal } }: Npc,
  others: readonly Contestant[],
  what: 'join' | 'stay' | 'share',
): Factor {
  const { kind, target } = goal;
  const isAboutThem = others.some(({ id }) => id === target);
  const points =
    isAboutThem && (kind === 'protect' || kind === 'score')
      ? RULES.target[kind]
      : RULES.goals[kind][what];
  return { points, reason: { type: 'goal', goal: kind, target } };
}

function fromFamily({ mind, ties }: Npc, others: readonly Contestant[]): Factor[] {
  const isFamily = others.some(({ id }) =>
    ties.some((tie) => tie.with === id && (tie.kind === 'family' || tie.kind === 'partner')),
  );
  if (mind.value !== 'family' || !isFamily) return [];
  return [{ points: RULES.familyBonus, reason: { type: 'value', value: 'family' } }];
}

/** Only one can live. How much that presses on someone depends on who they are. */
function fromPressure({ mind }: Npc, now: number): Factor {
  const { fromDay, most, ownLifePercent, noKillingPercent } = RULES.pressure;
  const share = Math.max(0, clockAt(now).day - fromDay) / (CONFIG.run.days - fromDay);
  const value =
    mind.value === 'own-life' ? ownLifePercent : mind.value === 'no-killing' ? noKillingPercent : 100;
  const goal = RULES.goals[mind.goal.kind].pressurePercent;
  const nerves = 150 - mind.traits.calm;
  return {
    points: (most * share * value * goal * nerves) / 1_000_000,
    reason: because('days-running-out'),
  };
}

/** Whether to travel with these people. */
export function weighJoining(me: Npc, others: readonly Contestant[], now: number): Verdict {
  const { stranger, trustingPercent, timidPercent } = RULES.join;
  const strangers = others.filter(({ id }) => !me.ties.some((tie) => tie.with === id));
  return judge([
    ...fromFeelings(me, others, now),
    fromGoal(me, others, 'join'),
    ...fromFamily(me, others),
    fromTrait(me.mind, 'trusting', trustingPercent),
    fromTimidity(me.mind, timidPercent),
    fromPressure(me, now),
    ...(strangers.length > 0
      ? [{ points: stranger, reason: because('stranger', strangers[0]?.id ?? null) }]
      : []),
  ]);
}

/** Whether to stay with the group. Below zero they are unhappy, and far below they want to leave. */
export function weighStaying(me: Npc, others: readonly Contestant[], now: number): Verdict {
  const { mind } = me;
  const rules = RULES.stay;
  const factors: Factor[] = [
    { points: rules.usedToCompany, reason: because('used-to-company') },
    ...fromFeelings(me, others, now),
    fromGoal(me, others, 'stay'),
    ...fromFamily(me, others),
    fromTrait(mind, 'loyal', rules.loyalPercent),
    fromTimidity(mind, rules.timidPercent),
    fromPressure(me, now),
  ];
  if (foodOf(me) === 0 && isHungry(me, now) && others.every((other) => foodOf(other) === 0)) {
    factors.push({ points: rules.hungry, reason: { type: 'need', need: 'hungry' } });
  }
  for (const other of others) {
    if (!isSlow(other) || other.id === mind.goal.target) continue;
    const points = (rules.slowedDown * (100 - mind.traits.generous)) / 50 / others.length;
    factors.push({ points, reason: because('slowed-down', other.id) });
  }
  const [richest] = [...others].sort((a, b) => foodOf(b) - foodOf(a));
  const surplus = richest ? foodOf(richest) - foodOf(me) : 0;
  if (richest && surplus > 0 && wouldSteal(me, others, now)) {
    const points = rules.temptation * Math.min(surplus, rules.temptingItems);
    factors.push({ points, reason: because('has-more-food', richest.id) });
  }
  const loss = recentDeath(mind, now);
  if (loss) {
    factors.push({
      points: ((mind.traits.trusting - 50) * rules.deathPercent) / 100,
      reason: { type: 'memory', memory: 'death', of: loss.who, time: loss.time },
    });
  }
  if (mind.clash) {
    const points = (rules.clash * (150 - mind.traits.calm)) / 100;
    factors.push({ points, reason: because(mind.clash, mind.goal.target) });
  }
  return judge(factors);
}

/** Whether to give food to someone who has none. */
export function weighSharing(me: Npc, other: Contestant, now: number): Verdict {
  const { generousPercent, plenty, last, hungry, fairness, ownLife } = RULES.share;
  const factors = [
    ...fromFeelings(me, [other], now),
    fromGoal(me, [other], 'share'),
    ...fromFamily(me, [other]),
    fromTrait(me.mind, 'generous', generousPercent),
  ];
  const food = foodOf(me);
  const need = (points: number, need: Extract<Reason, { type: 'need' }>['need']) =>
    factors.push({ points, reason: { type: 'need', need } });
  if (food === 1) need(last, 'last-food');
  if (food >= 3) need(plenty, 'plenty-of-food');
  if (isHungry(me, now)) need(hungry, 'hungry');
  const { value } = me.mind;
  if (value === 'fairness') factors.push({ points: fairness, reason: { type: 'value', value } });
  if (value === 'own-life') factors.push({ points: ownLife, reason: { type: 'value', value } });
  return judge(factors);
}

const isHungry = ({ nourishedUntil }: Contestant, now: number): boolean =>
  nourishedUntil - now <= hoursToTicks(CONFIG.npc.eatWhenHoursLeft);

const isSlow = ({ health, maxHealth }: Contestant): boolean =>
  health * 100 < maxHealth * RULES.slowBelowHealthPercent;

const recentDeath = ({ memories }: Mind, now: number) =>
  memories.findLast(({ kind, time }) => kind === 'death' && now - time <= startOfDay(2));

/** Two people have come close, and at least one of them has noticed the other. */
export function meet(draft: DraftState, pair: readonly [ContestantId, ContestantId], noticedBy: readonly ContestantId[]): void {
  for (const id of noticedBy) {
    const other = pair[0] === id ? pair[1] : pair[0];
    impress(draft, id, other);
  }
  for (const id of noticedBy) {
    const other = pair[0] === id ? pair[1] : pair[0];
    if (approach(draft, id, other)) return;
  }
}

function impress(draft: DraftState, id: ContestantId, other: ContestantId): void {
  updateMind(draft, id, (mind) => {
    // Always the same for the same two people, even if they forget each other in between.
    const rng = () => deriveRng(draft.seed, RNG_STREAM.impressions, id, other);
    const known = getToKnow(mind, other, () => firstImpression(rng(), mind.traits));
    if (known === mind) return mind;
    const ties = draft.contestants[id]?.ties ?? [];
    const isPassing = (stranger: ContestantId) =>
      stranger !== other &&
      stranger !== draft.playerId &&
      !ties.some((tie) => tie.with === stranger) &&
      !areCompanions(draft, id, stranger) &&
      !mind.memories.some(({ who }) => who === stranger);
    const passing = known.feelings.filter(({ toward }) => isPassing(toward));
    if (passing.length <= CONFIG.character.strangersRemembered) return known;
    return { ...known, feelings: known.feelings.filter((feeling) => feeling !== passing[0]) };
  });
}

/**
 * Someone thinks about joining a person they noticed, and if they like the idea, speaks up. True
 * if they did, whatever came of it.
 */
function approach(draft: DraftState, id: ContestantId, otherId: ContestantId): boolean {
  const me = npcOf(draft, id);
  const other = npcOf(draft, otherId);
  if (!me || !other) return false;
  // Strangers are left to sleep.
  if (isAsleep(other) && !isFondOf(me.mind, otherId, draft.time)) return false;

  const theirs = partyOf(draft, otherId);
  let mine = partyOf(draft, id);
  if (mine.some((member) => wereTurnedAway(draft, member, theirs))) return false;
  const wish = weighJoining(me, theirs.map((member) => draft.contestants[member] as Contestant), draft.time);
  if (!wish.isYes) {
    keepAway(draft, id, otherId, wish.reasons);
    return false;
  }
  const isLeavingForThem = me.mind.goal.kind === 'protect' && me.mind.goal.target === otherId;
  if (mine.length + theirs.length > RULES.maxGroup) {
    if (!isLeavingForThem || mine.length === 1 || theirs.length + 1 > RULES.maxGroup) return false;
    mine = [id];
  }

  if (isAsleep(other)) draft.contestants[otherId] = wake(other, draft.time);
  draft.meetings = draft.meetings.map((meeting) =>
    meeting.between.includes(id) && meeting.between.includes(otherId)
      ? { ...meeting, aware: meeting.between }
      : meeting,
  );
  impress(draft, otherId, id);

  const verdicts = new Map([[id, wish]]);
  for (const member of [...theirs, ...mine]) {
    const npc = npcOf(draft, member);
    if (member === id || !npc || isAsleep(npc)) continue;
    const newcomers = theirs.includes(member) ? mine : theirs;
    for (const newcomer of newcomers) impress(draft, member, newcomer);
    const known = npcOf(draft, member) as Npc;
    const verdict = weighJoining(
      known,
      newcomers.map((newcomer) => draft.contestants[newcomer] as Contestant),
      draft.time,
    );
    if (!verdict.isYes) {
      record(draft, member, 'refused', newcomers, verdict.reasons);
      if (theirs.includes(member)) {
        updateMind(draft, id, (mind) => remember(mind, 'turned-away', member, draft.time));
      }
      return true;
    }
    verdicts.set(member, verdict);
  }

  if (mine.length === 1) leave(draft, id, 'parted', wish.reasons);
  const all = [...mine, ...theirs];
  unite(draft, all);
  for (const [member, { reasons }] of verdicts) {
    record(draft, member, 'joined', theirs.includes(member) ? mine : theirs, reasons);
  }
  for (const member of all) {
    // They have only just made up their minds, so nothing about today makes them think again.
    const { day } = clockAt(draft.time);
    const weighed = { 'new-day': day, 'food-short': day, 'slowed-down': day, death: day };
    updateMind(draft, member, (mind) => ({ ...mind, route: '', hasScattered: true, weighed }));
  }
  return true;
}

/** Whether any of these people have turned someone down not long ago. */
function wereTurnedAway(
  { contestants, time }: GameState,
  id: ContestantId,
  by: readonly ContestantId[],
): boolean {
  const since = time - hoursToTicks(RULES.askEveryHours);
  const memories = contestants[id]?.mind?.memories ?? [];
  return memories.some((m) => m.kind === 'turned-away' && by.includes(m.who) && m.time > since);
}

/** Note why someone keeps to themselves, unless it is for the same reason as last time. */
function keepAway(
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
      case 'situation':
        return reason.situation;
    }
  };
  return a.type === b.type && kindOf(a) === kindOf(b);
}

type Departure = 'parted' | 'slipped-away' | 'stole-food';

/** Leave the group, if they are in one. */
function leave(
  draft: DraftState,
  id: ContestantId,
  how: Departure,
  reasons: readonly Reason[],
  victim?: ContestantId,
): void {
  const others = companionsOf(draft, id);
  if (others.length === 0) return;
  const ids = others.map((other) => other.id);
  separate(draft, id, others.filter(isAsleep).map((other) => other.id));
  record(draft, id, how, victim === undefined ? ids : [victim], reasons);
  for (const other of ids) {
    const isRobbed = other === victim;
    const kind = how === 'stole-food' && !isRobbed ? 'slipped-away' : how;
    updateMind(draft, other, (mind) => remember(mind, kind, id, draft.time));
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

/** What an NPC does about other people when they are free, before choosing their next action. */
export function considerOthers(draft: DraftState, id: ContestantId): void {
  if (!npcOf(draft, id)) return;
  hearNews(draft, id);
  if (!groupOf(draft, id)) return;
  if (hasLostThem(draft, id)) {
    record(draft, id, 'lost', companionsOf(draft, id).map((other) => other.id));
    separate(draft, id);
    return;
  }
  if (carryOutPlan(draft, id)) return;
  askForFood(draft, id);
  thinkAgain(draft, id);
}

/** Take in the names read out at dawn, and give up a goal that has died with someone. */
function hearNews(draft: DraftState, id: ContestantId): void {
  const { day } = clockAt(draft.time);
  updateMind(draft, id, (mind) => {
    if (mind.newsDay === day) return mind;
    const dead = draft.contestants.filter(
      ({ id: other, death }) =>
        death !== null &&
        death.time < startOfDay(day) &&
        death.time >= startOfDay(mind.newsDay) &&
        (other === mind.goal.target || isFondOf(mind, other, draft.time)) &&
        !mind.memories.some(({ kind, who }) => kind === 'death' && who === other),
    );
    const informed = dead.reduce((m, { id: who }) => remember(m, 'death', who, draft.time), mind);
    return { ...informed, newsDay: day };
  });

  const { mind } = draft.contestants[id] as Npc;
  const { target } = mind.goal;
  const loss = mind.memories.find(({ kind, who }) => kind === 'death' && who === target);
  if (target === null || !loss) return;
  const goal = drawOwnGoal(draft.rng, mind.traits);
  updateMind(draft, id, (current) => ({ ...current, goal }));
  const reason: Reason = { type: 'memory', memory: 'death', of: target, time: loss.time };
  record(draft, id, 'changed-goal', [target], [reason]);
}

/** Nobody is in sight, and going back to where they were last seen has not helped. */
function hasLostThem(draft: DraftState, id: ContestantId): boolean {
  const { mind } = draft.contestants[id] as Npc;
  if (companionsInSight(draft, id).length > 0) return false;
  return mind.companionSeenAt === null && mind.route === '';
}

/** Slip away if the moment has come. True if they are gone. */
function carryOutPlan(draft: DraftState, id: ContestantId): boolean {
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
  const isFood = ({ kind }: { kind: string }) => kind === 'food';
  draft.contestants[victim.id] = { ...victim, items: victim.items.filter((item) => !isFood(item)) };
  draft.contestants[id] = { ...me, items: [...me.items, ...victim.items.filter(isFood)] };
  leave(draft, id, 'stole-food', plan.reasons, victim.id);
  return true;
}

function askForFood(draft: DraftState, id: ContestantId): void {
  const me = draft.contestants[id] as Npc;
  const { time } = draft;
  const { askedAt } = me.mind;
  if (foodOf(me) > 0 || !isHungry(me, time)) return;
  if (askedAt !== null && time - askedAt < hoursToTicks(RULES.askEveryHours)) return;
  const [giver] = companionsInSight(draft, id)
    .filter((other) => distance(other.position, me.position) <= CONFIG.contact.distance)
    .filter((other) => foodOf(other) > 0 && !isAsleep(other))
    .sort((a, b) => foodOf(b) - foodOf(a) || a.id - b.id);
  if (!giver?.mind) return;

  const verdict = weighSharing(giver as Npc, me, time);
  const kind: MemoryKind & ('refused-food' | 'gave-last-food' | 'shared-food') = !verdict.isYes
    ? 'refused-food'
    : foodOf(giver) === 1
      ? 'gave-last-food'
      : 'shared-food';
  record(draft, giver.id, kind, [id], verdict.reasons);
  let { items } = me;
  if (verdict.isYes) {
    const index = giver.items.findIndex((item) => item.kind === 'food');
    items = [...items, ...giver.items.slice(index, index + 1)];
    draft.contestants[giver.id] = { ...giver, items: giver.items.filter((_, i) => i !== index) };
  }
  const mind = { ...remember(me.mind, kind, giver.id, time), askedAt: time };
  draft.contestants[id] = { ...me, items, mind };
}

/** Weigh the group again if there is a new reason to, at most once a day for each kind. */
function thinkAgain(draft: DraftState, id: ContestantId): void {
  const { day } = clockAt(draft.time);
  const isNewDay = (draft.contestants[id] as Npc).mind.weighed['new-day'] !== day;
  if (isNewDay && day > 1) {
    for (const { id: other } of companionsInSight(draft, id)) {
      updateMind(draft, id, (mind) => remember(mind, 'stood-by', other, draft.time));
    }
  }
  const me = draft.contestants[id] as Npc;
  const { mind } = me;
  const others = companionsOf(draft, id);
  const concerns: Record<Concern, boolean> = {
    'new-day': day > 1,
    'food-short': foodOf(me) === 0 && isHungry(me, draft.time),
    'slowed-down': others.some(isSlow),
    clash: mind.clash !== null,
    death: recentDeath(mind, draft.time) !== undefined,
  };
  const fresh = (Object.keys(concerns) as Concern[]).filter(
    (concern) => concerns[concern] && mind.weighed[concern] !== day,
  );
  if (fresh.length === 0) return;

  const verdict = weighStaying(me, others, draft.time);
  const weighed = { ...mind.weighed, ...Object.fromEntries(fresh.map((concern) => [concern, day])) };
  updateMind(draft, id, (current) => ({ ...current, weighed, clash: null, plan: null }));
  const ids = others.map((other) => other.id);
  if (verdict.isYes) {
    record(draft, id, 'stayed', ids, verdict.reasons);
  } else if (verdict.score >= RULES.argueFrom) {
    record(draft, id, 'argued', ids, verdict.reasons);
    for (const other of ids) {
      updateMind(draft, other, (current) => remember(current, 'argued', id, draft.time));
    }
  } else {
    const how = wayToLeave(me, others, draft.time);
    const reasons = [...verdict.reasons, ...how.reasons];
    if (how.type === 'parted') {
      leave(draft, id, 'parted', reasons);
      return;
    }
    record(draft, id, 'planned-to-leave', ids, reasons);
    const plan = { type: how.type, reasons };
    updateMind(draft, id, (current) => ({ ...current, plan }));
  }
}

/** Dishonest and selfish enough, not one for fairness, and not too fond of any of them. */
function wouldSteal({ mind }: Npc, others: readonly Contestant[], now: number): boolean {
  const { honest, generous, affection } = RULES.stealBelow;
  return (
    mind.traits.honest < honest &&
    mind.traits.generous < generous &&
    mind.value !== 'fairness' &&
    others.every(({ id }) => feelingToward(mind, id, now).affection < affection)
  );
}

/** Whether they say so to the others, and whether they mean to rob them. */
export function wayToLeave(
  me: Npc,
  others: readonly Contestant[],
  now: number,
): { type: Departure; reasons: Reason[] } {
  const { mind } = me;
  const { openFromHonest, slipAwayFromFear } = RULES;
  const { honest } = mind.traits;
  const isDishonest: Reason = { type: 'trait', trait: 'honest', isHigh: false };
  const feelings = others.map(({ id }) => ({ id, ...feelingToward(mind, id, now) }));
  if (wouldSteal(me, others, now)) return { type: 'stole-food', reasons: [isDishonest] };
  if (honest < openFromHonest) return { type: 'slipped-away', reasons: [isDishonest] };
  const feared = feelings.find(({ fear }) => fear >= slipAwayFromFear);
  if (!feared) return { type: 'parted', reasons: [] };
  const reason: Reason = { type: 'feeling', feeling: 'fear', isHigh: true, toward: feared.id };
  return { type: 'slipped-away', reasons: [reason] };
}

/** Still alive, as far as they know. */
export const isBelievedAlive = ({ memories }: Mind, id: ContestantId): boolean =>
  !memories.some(({ kind, who }) => kind === 'death' && who === id);
