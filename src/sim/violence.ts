import { clockAt } from './clock.ts';
import { slowdown } from './condition.ts';
import { CONFIG } from './config.ts';
import { foodOf, fromFeelings, isAsleep, isHungry, nervesOf, type Npc } from './factors.ts';
import { companionsInSight } from './groups.ts';
import { because, fromTrait, judge, type Factor, type Verdict } from './judge.ts';
import { distance } from './map.ts';
import type { Contestant, ContestantId, Fight, GameState, Item, ItemType, Position, Situation } from './types.ts';

/** How NPCs decide whether to attack, stop fighting or accept a truce. See judge.ts. */

const RULES = CONFIG.violence;
const FIGHTING = CONFIG.fighting;

type Shooter = keyof typeof FIGHTING.shots;
const isShooter = (weapon: ItemType | null): weapon is Shooter =>
  weapon !== null && Object.hasOwn(FIGHTING.shots, weapon);

/** The one they would fire: of several of a kind, one that is still loaded. */
export const itemInHand = (items: readonly Item[], weapon: ItemType | null): Item | undefined =>
  items.find(({ type, shots }) => type === weapon && shots !== 0) ?? items.find(({ type }) => type === weapon);

/** What a weapon does in ordinary hands. `null` is bare hands. */
export function profileOf(items: readonly Item[], weapon: ItemType | null): { hit: number; damage: number } {
  if (weapon === null) return FIGHTING.bareHands;
  if (isShooter(weapon) && !itemInHand(items, weapon)?.shots) return FIGHTING.empty;
  return FIGHTING.weapons[weapon as keyof typeof FIGHTING.weapons] ?? FIGHTING.bareHands;
}

const worth = (items: readonly Item[], weapon: ItemType | null): number => {
  const { hit, damage } = profileOf(items, weapon);
  return hit * damage;
};

/** What someone reaches for first, which is also what others see them carry. */
export function bestWeapon({ items }: Contestant): ItemType | null {
  const types = items.filter(({ kind }) => kind === 'weapon').map(({ type }) => type);
  return types.reduce<ItemType | null>((best, type) => (worth(items, type) > worth(items, best) ? type : best), null);
}

/** How long someone would last and how much they would deal out, by the look of them. */
function strengthOf(contestant: Contestant, weapon: ItemType | null, skill: number): number {
  const { slowedDamagePercent, damagePercentPerSkill } = FIGHTING;
  const able = 100 - slowedDamagePercent * slowdown(contestant) + damagePercentPerSkill * (skill - 5);
  return worth(contestant.items, weapon) * able * contestant.health;
}

/** How many times stronger they seem to be than the other, in doublings. Nobody can see skill. */
function advantageOver(me: Contestant, other: Contestant, mine = bestWeapon(me), theirs = bestWeapon(other)): number {
  const ratio = strengthOf(me, mine, me.stats.fighting) / strengthOf(other, theirs, 5);
  return Math.log2(ratio);
}

const within = (value: number, most: number): number => Math.min(most, Math.max(-most, value));

const hasTie = (me: Npc, id: ContestantId) => me.ties.filter((tie) => tie.with === id);

/** What they hold against each other, or like. Being afraid is no reason to attack. */
const fromHostility = (me: Npc, other: Contestant, now: number): Factor[] =>
  fromFeelings(me, [other], now)
    .filter(({ reason }) => reason.type !== 'feeling' || reason.feeling !== 'fear')
    .map(({ points, reason }) => ({ points: (-points * RULES.feelingPercent) / 100, reason }));

/** Only one can live, which is a reason to attack. */
const fromTime = (me: Npc, now: number): Factor => ({
  points: (RULES.attack.byDay[clockAt(now).day - 1] ?? 0) * nervesOf(me),
  reason: because('days-running-out'),
});

const situation = (points: number, kind: Situation, about: ContestantId): Factor =>
  ({ points, reason: because(kind, about) });

/** Whether a place is so close to the base that everyone who leaves it can see. */
export function isAtBase({ sites }: GameState, position: Position): boolean {
  const base = sites.find(({ kind }) => kind === 'base');
  return base !== undefined && distance(base.position, position) <= CONFIG.encounters.baseRange;
}

/** Whether to attack someone they have noticed. `more` is what else they have to go by. */
export function weighAttacking(state: GameState, me: Npc, other: Contestant, more: readonly Factor[] = []): Verdict {
  const { mind } = me;
  const { value, goal, outlook } = mind;
  const rules = RULES.attack;
  if (value === 'no-killing') {
    return { score: Number.NEGATIVE_INFINITY, isYes: false, reasons: [{ type: 'value', value }] };
  }
  const { time } = state;
  const isAboutThem = goal.target === other.id && (goal.kind === 'score' || goal.kind === 'protect');
  const goalPoints = isAboutThem ? rules.target[goal.kind as 'score' | 'protect'] : rules.goals[goal.kind];
  const edge = within(advantageOver(me, other) * rules.perDoubling, rules.mostFromStrength);
  const factors: Factor[] = [
    ...more,
    situation(rules.reluctance, 'no-harm-in-it', other.id),
    fromTrait(mind, 'bold', rules.boldPercent),
    fromTrait(mind, 'generous', rules.generousPercent),
    fromTrait(mind, 'honest', rules.honestPercent),
    fromTrait(mind, 'trusting', rules.trustingPercent),
    { points: rules.values[value], reason: { type: 'value', value } },
    { points: goalPoints, reason: { type: 'goal', goal: goal.kind, target: goal.target } },
    { points: rules.outlook[outlook], reason: { type: 'outlook', outlook } },
    ...fromHostility(me, other, time),
    fromTime(me, time),
    situation(edge, edge > 0 ? 'easy-target' : 'outmatched', other.id),
    ...hasTie(me, other.id).map(({ kind }) =>
      situation(rules.ties[kind], rules.ties[kind] > 0 ? 'bad-blood' : 'familiar-face', other.id)),
    ...companionsInSight(state, other.id).map((one) => situation(rules.companion, 'outmatched', one.id)),
  ];
  if (foodOf(me) === 0) factors.push({ points: rules.noFood, reason: { type: 'need', need: 'no-food' } });
  if (isHungry(me, time)) factors.push({ points: rules.hungry, reason: { type: 'need', need: 'hungry' } });
  if (isAsleep(other)) factors.push(situation(rules.asleep, 'asleep', other.id));
  if (isAtBase(state, other.position)) factors.push(situation(rules.crowd, 'outmatched', other.id));
  return judge(factors);
}

const sideIn = ({ between }: Fight, id: ContestantId): 0 | 1 => (between[0] === id ? 0 : 1);

const targetPoints = (me: Npc, other: Contestant, rules: { score: number; protect: number }): number | null => {
  const { kind, target } = me.mind.goal;
  return target === other.id && (kind === 'score' || kind === 'protect') ? rules[kind] : null;
};

/** Whether they have had enough of a fight. */
export function weighStopping(me: Npc, other: Contestant, fight: Fight, now: number): Verdict {
  const { mind } = me;
  const { value, goal, outlook } = mind;
  const rules = RULES.stop;
  const side = sideIn(fight, me.id);
  const edge = advantageOver(me, other, fight.inHand[side], fight.inHand[side === 0 ? 1 : 0]);
  const danger = within(-edge * rules.perDoubling, rules.mostFromStrength);
  // Late in the week, fewer people let go of a chance to be one of the last.
  const time = (percent: number): Factor[] => {
    const { points, reason } = fromTime(me, now);
    return [{ points: (points * percent) / 100, reason }];
  };
  const lost = Math.max(0, rules.hurtBelow - (100 * me.health) / me.maxHealth);
  return judge([
    situation(rules.eagerness, 'no-harm-in-it', other.id),
    situation((lost * rules.hurtPercent) / 100, 'badly-hurt', other.id),
    situation(danger, danger > 0 ? 'outmatched' : 'easy-target', other.id),
    fromTrait(mind, 'bold', rules.boldPercent),
    { points: rules.values[value], reason: { type: 'value', value } },
    {
      points: targetPoints(me, other, rules.target) ?? rules.goals[goal.kind],
      reason: { type: 'goal', goal: goal.kind, target: goal.target },
    },
    { points: rules.outlook[outlook], reason: { type: 'outlook', outlook } },
    ...(side === 1 ? [situation(rules.wasAttacked, 'was-attacked', other.id)] : []),
    ...time(rules.timePercent),
    ...fromHostility(me, other, now).map(({ points, reason }) => ({ points: -points, reason })),
  ]);
}

/** Whether to spare someone who is as good as beaten. */
export function weighSparing(me: Npc, other: Contestant): Verdict {
  const { belowPercent, fromGenerous } = RULES.spare;
  const { value, traits } = me.mind;
  const isBeaten = other.health * 100 < other.maxHealth * belowPercent;
  const isAfterThem = (targetPoints(me, other, { score: 1, protect: 0 }) ?? 0) > 0;
  const reasons = [
    ...(value === 'no-killing' ? [{ type: 'value', value } as const] : []),
    ...(traits.generous >= fromGenerous ? [{ type: 'trait', trait: 'generous', isHigh: true } as const] : []),
  ];
  const isYes = isBeaten && !isAfterThem && reasons.length > 0;
  return { score: isYes ? 1 : -1, isYes, reasons };
}

/** Whether to stop because the other asks for it. */
export function weighTruce(me: Npc, other: Contestant, fight: Fight, withFood: boolean, now: number): Verdict {
  const { mind } = me;
  const { value } = mind;
  const rules = RULES.truce;
  const words = (other.stats.conversation - 5) * rules.perConversation;
  const isNeedy = foodOf(me) === 0 || isHungry(me, now);
  const wishes = weighStopping(me, other, fight, now).score;
  const forTarget = targetPoints(me, other, rules.target);
  return judge([
    situation(rules.reluctance, 'no-harm-in-it', other.id),
    situation(words, 'talked-round', other.id),
    // Someone about to give up anyway needs little persuasion.
    situation(wishes, wishes > 0 ? 'badly-hurt' : 'easy-target', other.id),
    fromTrait(mind, 'generous', rules.generousPercent),
    fromTrait(mind, 'bold', rules.boldPercent),
    { points: rules.values[value], reason: { type: 'value', value } },
    ...(forTarget === null
      ? []
      : [{ points: forTarget, reason: { type: 'goal', goal: mind.goal.kind, target: mind.goal.target } } as const]),
    ...(withFood ? [situation(rules.food + (isNeedy ? rules.foodWhenHungry : 0), 'offered-food', other.id)] : []),
    ...(sideIn(fight, me.id) === 1 ? [situation(rules.wasAttacked, 'was-attacked', other.id)] : []),
  ]);
}
