import { wake } from './actions.ts';
import { recordReaction, runFrom, weighReaction } from './alarm.ts';
import { firstImpression } from './character.ts';
import { clockAt, hoursToTicks, startOfDay } from './clock.ts';
import { isStarving } from './condition.ts';
import { CONFIG } from './config.ts';
import { foodOf, fromFeelings, fromPressure, isAsleep, isHungry, npcOf, type Npc } from './factors.ts';
import { fightItOut } from './fight.ts';
import { feelingToward, getToKnow, isFondOf, suspects } from './feelings.ts';
import {
  areCompanions,
  companionsInSight,
  companionsOf,
  groupOf,
  partyOf,
  record,
  separate,
  spotsRemembered,
  tellPlayer,
  unite,
  updateMind,
} from './groups.ts';
import { because, fromTrait, judge, type Factor, type Verdict } from './judge.ts';
import { reflect, rethinkGoal, undergo } from './lives.ts';
import { distance } from './map.ts';
import { lookForPrey } from './prowling.ts';
import { beSpokenTo, confront, exchangeNews, haveHadItOut, isAfter, noteFound, pursueRevenge, wantsToConfront } from './revenge.ts';
import { noticeLosses } from './suspicion.ts';
import { deriveRng, RNG_STREAM } from './rng.ts';
import { refusal, weighAttacking } from './violence.ts';
import { lookOutForPlayer } from './warnings.ts';
import type {
  Concern,
  Contestant,
  ContestantId,
  DraftState,
  GameEvent,
  GameState,
  Mind,
  Reason,
  SocialKind,
  Tie,
} from './types.ts';

/** How NPCs decide about each other. See judge.ts for how they weigh things. */

const RULES = CONFIG.social;

/** Being on their own frightens the timid. */
function fromTimidity({ traits }: Mind, percent: number): Factor {
  const points = (Math.max(0, 50 - traits.bold) * percent) / 100;
  return { points, reason: { type: 'trait', trait: 'bold', isHigh: false } };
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

/** Whether these two are partners or of the same family. */
const areKin = ({ ties }: Contestant, id: ContestantId): boolean =>
  ties.some((tie) => tie.with === id && (tie.kind === 'family' || tie.kind === 'partner'));

function fromFamily(me: Npc, others: readonly Contestant[]): Factor[] {
  if (me.mind.value !== 'family' || !others.some(({ id }) => areKin(me, id))) return [];
  return [{ points: RULES.familyBonus, reason: { type: 'value', value: 'family' } }];
}

/** What was once between them does not go away. */
function fromBadBlood({ ties }: Npc, others: readonly Contestant[], what: 'join' | 'stay'): Factor[] {
  const isBad = ({ kind, with: id }: Tie) =>
    (kind === 'ex' || kind === 'rival') && others.some((other) => other.id === id);
  const points = RULES.badBlood[what];
  return ties.filter(isBad).map((tie) => ({ points, reason: because('bad-blood', tie.with) }));
}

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
    ...fromBadBlood(me, others, 'stay'),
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
  if (loss?.who != null) {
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

/** Whether to give food to someone who has none. An outsider is neither a companion nor a tie. */
export function weighSharing(
  me: Npc,
  other: Contestant,
  now: number,
  isOutsider = false,
): Verdict {
  const { stranger, companion, generousPercent, plenty, last, hungry, fairness, ownLife } = RULES.share;
  const { outlook } = me.mind;
  const factors: Factor[] = [
    ...fromFeelings(me, [other], now),
    fromGoal(me, [other], 'share'),
    ...fromFamily(me, [other]),
    fromTrait(me.mind, 'generous', generousPercent),
    { points: RULES.outlook[outlook].share, reason: { type: 'outlook', outlook } },
  ];
  factors.push(
    isOutsider
      ? { points: stranger, reason: because('stranger', other.id) }
      : { points: companion, reason: because('used-to-company') },
  );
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

/** Whether to take the food of a stranger who is asleep. */
export function weighRobbing(me: Npc, other: Contestant, now: number): Verdict {
  const { mind } = me;
  const rules = RULES.rob;
  const factors: Factor[] = [
    { points: rules.stranger, reason: because('stranger', other.id) },
    ...fromFeelings(me, [other], now).map(({ points, reason }) => ({ points: -points, reason })),
    fromTrait(mind, 'honest', -rules.honestPercent),
    fromTrait(mind, 'generous', -rules.generousPercent),
  ];
  if (foodOf(me) === 0) factors.push({ points: rules.noFood, reason: { type: 'need', need: 'no-food' } });
  if (isHungry(me, now)) factors.push({ points: rules.hungry, reason: { type: 'need', need: 'hungry' } });
  const { value, goal } = mind;
  if (value === 'fairness') factors.push({ points: rules.fairness, reason: { type: 'value', value } });
  if (value === 'own-life') factors.push({ points: rules.ownLife, reason: { type: 'value', value } });
  if (goal.kind === 'survive' || goal.kind === 'refuse') {
    factors.push({ points: rules[goal.kind], reason: { type: 'goal', goal: goal.kind, target: null } });
  }
  return judge(factors);
}

const isSlow = ({ health, maxHealth }: Contestant): boolean =>
  health * 100 < maxHealth * RULES.slowBelowHealthPercent;

/** Of someone they cared about. */
export const recentDeath = (mind: Mind, now: number) =>
  mind.memories.findLast(
    ({ kind, who, time }) =>
      kind === 'death' && now - time <= startOfDay(2) && who !== null && isFondOf(mind, who, now),
  );

/** What happens when an NPC attacks another. */
export type Fights = (draft: DraftState, attacker: ContestantId, victim: ContestantId, isSurprise: boolean) => GameEvent[];

/**
 * Two NPCs have come close, and at least one of them has noticed the other. Returns what the player
 * may hear of it, and any deaths.
 */
export function meet(
  draft: DraftState,
  pair: readonly [ContestantId, ContestantId],
  noticedBy: readonly ContestantId[],
  fight: Fights = fightItOut,
): GameEvent[] {
  for (const id of noticedBy) {
    const other = pair[0] === id ? pair[1] : pair[0];
    impress(draft, id, other);
    noteFound(draft, id, other);
  }
  for (const id of noticedBy) {
    const otherId = pair[0] === id ? pair[1] : pair[0];
    const me = npcOf(draft, id);
    const other = npcOf(draft, otherId);
    if (!me || !other) continue;
    // Nobody lays a hand on the partner or family of a companion.
    if (kinAmong(draft, id, otherId)) continue;
    // Someone they met a moment ago may have made companions of the two.
    if (areCompanions(draft, id, otherId)) continue;
    // Those who only want food from a sleeper take it and go.
    if (isAsleep(other) && !me.isKiller && !isAfter(me.mind, otherId) && robSleeper(draft, id, otherId)) return [];
    const verdict = weighAttacking(draft, me, other);
    if (!verdict.isYes) continue;
    record(draft, id, 'attacked', [otherId], verdict.reasons);
    return fight(draft, id, otherId, !noticedBy.includes(otherId));
  }
  for (const id of noticedBy) {
    const other = pair[0] === id ? pair[1] : pair[0];
    if (wantsToConfront(draft, id, other)) return haveItOut(draft, id, other, fight);
  }
  for (const id of noticedBy) {
    const other = pair[0] === id ? pair[1] : pair[0];
    exchangeNews(draft, id, other);
  }
  for (const id of noticedBy) {
    const other = pair[0] === id ? pair[1] : pair[0];
    const events = approach(draft, id, other, fight);
    if (events) return events;
  }
  return [];
}

/** Someone tells another NPC to their face what they did. The other hears them out, or attacks. */
function haveItOut(draft: DraftState, id: ContestantId, otherId: ContestantId, fight: Fights): GameEvent[] {
  draft.contestants[otherId] = wake(draft.contestants[otherId] as Contestant, draft.time).contestant;
  beSpokenTo(draft, otherId, id);
  confront(draft, id, otherId);
  const verdict = weighAttacking(draft, npcOf(draft, otherId) as Npc, draft.contestants[id] as Contestant);
  const events: GameEvent[] = [];
  if (verdict.isYes && !kinAmong(draft, otherId, id)) {
    record(draft, otherId, 'attacked', [id], verdict.reasons);
    events.push(...fight(draft, otherId, id, false));
  }
  haveHadItOut(draft, id);
  return events;
}

export function impress(draft: DraftState, id: ContestantId, other: ContestantId): void {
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
 * Someone thinks about joining a person they noticed, and if they like the idea, speaks up. Null
 * if they did not, and otherwise what came of it, as for `meet`.
 */
function approach(draft: DraftState, id: ContestantId, otherId: ContestantId, fight: Fights): GameEvent[] | null {
  let me = npcOf(draft, id);
  const other = npcOf(draft, otherId);
  if (!me || !other) return null;
  if (me.isKiller) return null;
  if (other.isKiller) {
    keepAway(draft, id, otherId, [because('known-killer', otherId)]);
    return null;
  }
  const kin = kinAmong(draft, id, otherId);
  if (kin && !areKin(me, otherId)) {
    // Whoever has a partner or relative among the others is the one to speak to them.
    impress(draft, ...kin);
    return approach(draft, ...kin, fight);
  }
  if (isAsleep(other) && !isFondOf(me.mind, otherId, draft.time)) return null;
  helpOut(draft, id, otherId);
  helpOut(draft, otherId, id);

  me = npcOf(draft, id) as Npc;
  let theirs = partyOf(draft, otherId);
  let mine = partyOf(draft, id);
  const isForKin = areKin(me, otherId);
  // Nobody but partners and family joins the player's group without a word to the player.
  const isPlayers = [...mine, ...theirs].some((member) => draft.contestants[member]?.mind === null);
  if (isPlayers && !isForKin) return null;
  if (isForKin ? wereTurnedAway(draft, id, [otherId]) : mine.some((member) => wereTurnedAway(draft, member, theirs))) return null;
  const weigh = (who: Npc, others: readonly ContestantId[]) =>
    weighJoining(who, others.map((member) => draft.contestants[member] as Contestant), draft.time);
  let wish = weigh(me, theirs);
  if (!wish.isYes) {
    keepAway(draft, id, otherId, wish.reasons);
    return null;
  }
  const isLeavingForThem = me.mind.goal.kind === 'protect' && me.mind.goal.target === otherId;
  if (mine.length + theirs.length > RULES.maxGroup) {
    // Some leave their group for the one they came for, and relatives do so for each other.
    if (mine.length > 1 && theirs.length < RULES.maxGroup && (isLeavingForThem || isForKin)) {
      mine = [id];
    } else if (isForKin) {
      if (mine.length === RULES.maxGroup) mine = [id];
      theirs = [otherId];
      wish = weigh(me, theirs);
      if (!wish.isYes) return null;
    } else {
      return null;
    }
  }

  const isUnaware = draft.meetings.some(({ between, aware }) => between.includes(id) && between.includes(otherId) && !aware.includes(otherId));
  const wasAsleep = isAsleep(other);
  if (wasAsleep) draft.contestants[otherId] = wake(draft.contestants[otherId] as Contestant, draft.time).contestant;
  draft.meetings = draft.meetings.map((meeting) =>
    meeting.between.includes(id) && meeting.between.includes(otherId)
      ? { ...meeting, aware: meeting.between }
      : meeting,
  );
  impress(draft, otherId, id);
  const alarmed = isUnaware ? startle(draft, id, otherId, wasAsleep, fight) : null;
  if (alarmed) return alarmed;

  /** Members with a partner or relative on the other side. They decide for their side. */
  const kinOf = (side: readonly ContestantId[], others: readonly ContestantId[]) =>
    side.filter((member) => others.some((one) => areKin(draft.contestants[member] as Contestant, one)));
  const deciding = [...kinOf(mine, theirs), ...kinOf(theirs, mine)];
  for (const member of deciding) {
    draft.contestants[member] = wake(draft.contestants[member] as Contestant, draft.time).contestant;
  }
  const reasons = new Map([[id, wish.reasons]]);
  for (const member of [...theirs, ...mine]) {
    const npc = npcOf(draft, member);
    if (member === id || !npc || isAsleep(npc)) continue;
    const newcomers = theirs.includes(member) ? mine : theirs;
    for (const newcomer of newcomers) impress(draft, member, newcomer);
    if (deciding.length > 0 && !deciding.includes(member)) {
      const side = theirs.includes(member) ? theirs : mine;
      const decider = deciding.find((one) => side.includes(one)) as ContestantId;
      reasons.set(member, [because('up-to-companion', decider)]);
      continue;
    }
    const verdict = weigh(npcOf(draft, member) as Npc, newcomers);
    if (!verdict.isYes) {
      record(draft, member, 'refused', newcomers, verdict.reasons);
      if (theirs.includes(member)) {
        undergo(draft, id, 'turned-away', member);
      }
      return [];
    }
    reasons.set(member, verdict.reasons);
  }

  if (mine.length === 1) leave(draft, id, 'parted', wish.reasons);
  if (theirs.length === 1) leave(draft, otherId, 'parted', reasons.get(otherId) ?? []);
  joinUp(draft, mine, theirs, reasons);
  for (const [side, others] of [[mine, theirs], [theirs, mine]] as const) {
    for (const newcomer of others) tellPlayer(draft, newcomer, 'brought', side);
  }
  return [];
}

/** An NPC has spoken to another who had not noticed them. Null if that one is calm about it. */
function startle(draft: DraftState, id: ContestantId, otherId: ContestantId, wasAsleep: boolean, fight: Fights): GameEvent[] | null {
  const by = draft.contestants[id] as Contestant;
  const isWithKin = kinAmong(draft, otherId, id) !== null;
  const reaction = weighReaction(npcOf(draft, otherId) as Npc, { by, how: 'startled', wasAsleep, isWithKin }, draft.time);
  if (reaction.reaction === 'calms-down') return null;
  recordReaction(draft, otherId, id, reaction);
  if (reaction.reaction === 'runs') runFrom(draft, otherId, id);
  if (reaction.reaction !== 'raises-weapon') return [];
  // The other has come to talk, and backs away unless it comes to blows.
  const verdict = weighAttacking(draft, npcOf(draft, otherId) as Npc, by);
  if (!verdict.isYes) return [];
  record(draft, otherId, 'attacked', [id], verdict.reasons);
  return fight(draft, otherId, id, false);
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
  draft: DraftState,
  id: ContestantId,
  otherId: ContestantId,
): [ContestantId, ContestantId] | null {
  const partyAt = (one: ContestantId) => [
    draft.contestants[one] as Contestant,
    ...companionsInSight(draft, one),
  ];
  const others = partyAt(otherId);
  for (const mine of partyAt(id)) {
    const theirs = others.find((other) => areKin(mine, other.id));
    if (theirs && mine.mind && theirs.mind) return [mine.id, theirs.id];
  }
  return null;
}

/** Take the food of a sleeper that nobody is watching over, or not. They find out when they wake up. */
function robSleeper(draft: DraftState, id: ContestantId, otherId: ContestantId): boolean {
  const me = npcOf(draft, id) as Npc;
  const other = npcOf(draft, otherId) as Npc;
  const isWatched = companionsInSight(draft, otherId).some((companion) => !isAsleep(companion));
  if (foodOf(other) === 0 || isWatched || me.ties.some((tie) => tie.with === otherId)) return false;
  const verdict = weighRobbing(me, other, draft.time);
  if (!verdict.isYes) return false;
  takeFood(draft, id, otherId);
  updateMind(draft, otherId, (mind) => ({ ...mind, isRobbed: true }));
  record(draft, id, 'robbed-sleeper', [otherId], verdict.reasons);
  return true;
}

function takeFood(draft: DraftState, id: ContestantId, victimId: ContestantId): void {
  const isFood = ({ kind }: { kind: string }) => kind === 'food';
  const me = draft.contestants[id] as Contestant;
  const victim = draft.contestants[victimId] as Contestant;
  draft.contestants[victimId] = { ...victim, items: victim.items.filter((item) => !isFood(item)) };
  draft.contestants[id] = { ...me, items: [...me.items, ...victim.items.filter(isFood)] };
}

/** Someone who starves asks a person they come across for food, unless they asked not long ago. */
function helpOut(draft: DraftState, giverId: ContestantId, takerId: ContestantId): void {
  const giver = npcOf(draft, giverId) as Npc;
  const taker = npcOf(draft, takerId) as Npc;
  if (foodOf(giver) === 0 || foodOf(taker) > 0 || !isStarving(taker, draft.time)) return;
  if (isAsleep(taker) || !mayAsk(taker, draft.time)) return;
  impress(draft, giverId, takerId);
  impress(draft, takerId, giverId);
  const isOutsider = !giver.ties.some((tie) => tie.with === takerId);
  give(draft, giverId, takerId, isOutsider);
}

const mayAsk = ({ mind: { askedAt } }: Npc, now: number): boolean =>
  askedAt === null || now - askedAt >= hoursToTicks(RULES.askEveryHours);

/** Whether any of these people have turned someone down not long ago. */
function wereTurnedAway(
  { contestants, time }: GameState,
  id: ContestantId,
  by: readonly ContestantId[],
): boolean {
  const since = time - hoursToTicks(RULES.askEveryHours);
  const memories = contestants[id]?.mind?.memories ?? [];
  return by.some((who) =>
    memories.some((m) => m.kind === 'turned-away' && m.who === who && m.time > since),
  );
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
    }
  };
  return a.type === b.type && kindOf(a) === kindOf(b);
}

type Departure = 'parted' | 'slipped-away' | 'stole-food';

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

/** What an NPC does about other people when they are free, before choosing their next action. */
export function considerOthers(draft: DraftState, id: ContestantId): void {
  if (!npcOf(draft, id)) return;
  noticeLosses(draft, id);
  reflect(draft, id);
  missFood(draft, id);
  pursueRevenge(draft, id);
  lookForPrey(draft, id);
  lookOutForPlayer(draft, id);
  if (!groupOf(draft, id)) return;
  if (hasLostThem(draft, id)) {
    const ids = companionsOf(draft, id).map((other) => other.id);
    tellPlayer(draft, id, 'lost', ids);
    record(draft, id, 'lost', ids);
    separate(draft, id);
    return;
  }
  if (carryOutPlan(draft, id)) return;
  tellEachOther(draft, id);
  askForFood(draft, id);
  thinkAgain(draft, id);
}

/** Companions pass on where there is something to find, and where there is nothing left. */
function tellEachOther(draft: DraftState, id: ContestantId): void {
  const inSight = companionsInSight(draft, id);
  for (const { id: otherId } of inSight) {
    const me = draft.contestants[id] as Npc;
    const other = npcOf(draft, otherId);
    if (!other) continue;
    const discovered = union(me.discovered, other.discovered);
    const finishedSites = union(me.mind.finishedSites, other.mind.finishedSites);
    const isNew = (spot: Mind['foraged'][number]) =>
      !me.mind.foraged.some(({ position }) => distance(position, spot.position) === 0);
    const news = other.mind.foraged.filter(isNew);
    // Their own spots come last, and so are the last to be forgotten.
    const foraged = news.length
      ? [...news, ...me.mind.foraged].slice(-spotsRemembered(inSight.length))
      : me.mind.foraged;
    draft.contestants[id] = { ...me, discovered, mind: { ...me.mind, finishedSites, foraged } };
  }
}

const union = (mine: readonly number[], theirs: readonly number[]): readonly number[] =>
  theirs.every((id) => mine.includes(id)) ? mine : [...new Set([...mine, ...theirs])];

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
  takeFood(draft, id, victim.id);
  leave(draft, id, 'stole-food', plan.reasons, victim.id);
  return true;
}

function askForFood(draft: DraftState, id: ContestantId): void {
  const me = draft.contestants[id] as Npc;
  const { time } = draft;
  if (foodOf(me) > 0 || !isHungry(me, time) || !mayAsk(me, time)) return;
  const [giver] = companionsInSight(draft, id)
    .filter((other) => distance(other.position, me.position) <= CONFIG.contact.distance)
    .filter((other) => foodOf(other) > 0 && !isAsleep(other))
    .sort((a, b) => foodOf(b) - foodOf(a) || a.id - b.id);
  if (giver?.mind) give(draft, giver.id, id, false);
  if (!giver || giver.mind) return;
  // The player decides for themselves, and can only be told.
  updateMind(draft, id, (mind) => ({ ...mind, askedAt: time, askedPlayerAt: time }));
  tellPlayer(draft, id, 'hungry', [giver.id]);
}

/** They asked the player for food a while ago. If nothing came of it, they remember that like any other refusal. */
function missFood(draft: DraftState, id: ContestantId): void {
  const { playerId, time } = draft;
  const { mind } = draft.contestants[id] as Npc;
  const { askedPlayerAt: askedAt } = mind;
  if (askedAt === null) return;
  const isFed = mind.memories.some(
    ({ kind, who, time: when }) => (kind === 'shared-food' || kind === 'gave-last-food') && who === playerId && when >= askedAt,
  );
  if (!isFed && time - askedAt < hoursToTicks(RULES.playerAnswerHours)) return;
  updateMind(draft, id, (current) => ({ ...current, askedPlayerAt: null }));
  if (isFed) return;
  record(draft, playerId, 'refused-food', [id]);
  undergo(draft, id, 'refused-food', playerId);
  rethinkGoal(draft, id, 'refused-food', playerId);
}

/** Someone has been asked for food, and gives it or not. */
function give(
  draft: DraftState,
  giverId: ContestantId,
  takerId: ContestantId,
  isOutsider: boolean,
): void {
  const giver = draft.contestants[giverId] as Npc;
  const taker = draft.contestants[takerId] as Npc;
  const verdict = weighSharing(giver, taker, draft.time, isOutsider);
  const kind = !verdict.isYes
    ? 'refused-food'
    : foodOf(giver) === 1
      ? 'gave-last-food'
      : 'shared-food';
  record(draft, giverId, kind, [takerId], verdict.reasons);
  if (verdict.isYes) {
    const index = giver.items.findIndex((item) => item.kind === 'food');
    const items = [...taker.items, ...giver.items.slice(index, index + 1)];
    draft.contestants[takerId] = { ...taker, items };
    draft.contestants[giverId] = { ...giver, items: giver.items.filter((_, i) => i !== index) };
  }
  updateMind(draft, takerId, (mind) => ({ ...mind, askedAt: draft.time }));
  undergo(draft, takerId, kind, giverId);
  rethinkGoal(draft, takerId, kind, giverId);
}

/** Weigh the group again if there is a new reason to, at most once a day for each kind. */
function thinkAgain(draft: DraftState, id: ContestantId): void {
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
  const concerns: Record<Concern, boolean> = {
    'new-day': day > 1,
    'food-short': foodOf(me) === 0 && isHungry(me, draft.time),
    'slowed-down': others.some(isSlow),
    clash: mind.clash !== null,
    death: recentDeath(mind, draft.time) !== undefined,
    suspicion: others.some((other) => suspects(mind, other.id)),
  };
  const fresh = (Object.keys(concerns) as Concern[]).filter(
    (concern) => concerns[concern] && mind.weighed[concern] !== day,
  );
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
