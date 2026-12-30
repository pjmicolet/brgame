import { hoursToTicks } from '../clock.ts';
import { isStarving } from '../condition.ts';
import { CONFIG } from '../config.ts';
import { foodOf, fromFamily, fromFeelings, fromGoal, isAsleep, isHungry, type Npc, npcOf } from '../factors.ts';
import { companionsInSight, record, tellPlayer, updateMind } from '../groups.ts';
import { because, type Factor, fromTrait, judge, type Verdict } from '../judge.ts';
import { rethinkGoal, undergo } from '../lives.ts';
import { distance } from '../map.ts';
import { memoriesOf } from '../memories.ts';
import type { Contestant, ContestantId, DraftState, Reason } from '../types.ts';
import { impress } from './impressions.ts';

const RULES = CONFIG.social;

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

/** Take the food of a sleeper that nobody is watching over, or not. They find out when they wake up. */
export function robSleeper(draft: DraftState, id: ContestantId, otherId: ContestantId): boolean {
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

export function takeFood(draft: DraftState, id: ContestantId, victimId: ContestantId): void {
  const isFood = ({ kind }: { kind: string }) => kind === 'food';
  const me = draft.contestants[id] as Contestant;
  const victim = draft.contestants[victimId] as Contestant;
  draft.contestants[victimId] = { ...victim, items: victim.items.filter((item) => !isFood(item)) };
  draft.contestants[id] = { ...me, items: [...me.items, ...victim.items.filter(isFood)] };
}

/** Someone who starves asks a person they come across for food, unless they asked not long ago. */
export function helpOut(draft: DraftState, giverId: ContestantId, takerId: ContestantId): void {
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

export function askForFood(draft: DraftState, id: ContestantId): void {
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
export function missFood(draft: DraftState, id: ContestantId): void {
  const { playerId, time } = draft;
  const { mind } = draft.contestants[id] as Npc;
  const { askedPlayerAt: askedAt } = mind;
  if (askedAt === null) return;
  const isFed = memoriesOf(mind).some(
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
