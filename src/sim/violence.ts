import { clockAt } from './clock.ts';
import { slowdown } from './condition.ts';
import { CONFIG } from './config.ts';
import { areKin, foodOf, fromFeelings, isAsleep, isHungry, nervesOf, type Npc } from './factors.ts';
import { companionsInSight } from './groups.ts';
import { asSeenBy } from './gun-looks.ts';
import { fromHardening } from './hardening.ts';
import { isGun, isShooter } from './items.ts';
import { because, fromTrait, judge, type Factor, type Verdict } from './judge.ts';
import { weighBreakingOff, weighKilling } from './killers.ts';
import { distance } from './map.ts';
import { foesOf, handOf, isActive, matesNearby, matesOf, sideOf } from './sides.ts';
import type { Contestant, ContestantId, Fight, GameState, Item, ItemType, Position, Reason, Situation } from './types.ts';

/** How NPCs decide whether to attack, stop fighting or accept a truce. See judge.ts. */

const RULES = CONFIG.violence;
const FIGHTING = CONFIG.fighting;

/** The one they would fire: of several of a kind, one that is still loaded. */
export const itemInHand = (items: readonly Item[], weapon: ItemType | null): Item | undefined =>
  items.find(({ type, shots }) => type === weapon && shots !== 0) ?? items.find(({ type }) => type === weapon);

interface Profile {
  /** Of each try. */
  hit: number;
  damage: number;
  /** How often it can hit in one turn. More than once only for a burst. */
  tries: number;
  /** Chance that a hit is critical even though the other was aware. */
  criticalPercent: number;
}

const ONE_BLOW = { tries: 1, criticalPercent: 0 };

/** What a weapon does in ordinary hands. `null` is bare hands. */
export function profileOf(items: readonly Item[], weapon: ItemType | null): Profile {
  const shots = itemInHand(items, weapon)?.shots ?? 0;
  if (isShooter(weapon) && shots === 0) return { ...FIGHTING.empty, ...ONE_BLOW };
  const usual = FIGHTING.weapons[weapon as keyof typeof FIGHTING.weapons] ?? FIGHTING.bareHands;
  if (!isGun(weapon)) return { ...usual, ...ONE_BLOW };
  const { burst, criticalPercent } = FIGHTING.guns[weapon];
  return { ...usual, tries: Math.min(burst, shots), criticalPercent };
}

/** The damage to expect of a turn, in hundredths, leaving aside the most that one can do. */
export function worth(items: readonly Item[], weapon: ItemType | null): number {
  const { hit, damage, tries, criticalPercent } = profileOf(items, weapon);
  const extraPercent = (criticalPercent * (FIGHTING.critical.damagePercent - 100)) / 100;
  return (tries * hit * damage * (100 + extraPercent)) / 100;
}

/** Every type of weapon they carry, and null for bare hands. */
export function weaponChoices({ items }: Contestant): (ItemType | null)[] {
  const types = items.filter(({ kind }) => kind === 'weapon').map(({ type }) => type);
  return [...new Set([...types, null])];
}

/** What someone reaches for first. */
export function bestWeapon(contestant: Contestant): ItemType | null {
  const { items } = contestant;
  return weaponChoices(contestant).reduce((best, type) => (worth(items, type) > worth(items, best) ? type : best), null);
}

/** The weapon that `me` sees on someone: a gun before anything else, unless they know that it is empty. */
export function weaponSeenOn(me: Contestant, other: Contestant): ItemType | null {
  const seen = asSeenBy(me, other);
  const guns = seen.items.filter(({ type, shots }) => isGun(type) && shots !== 0);
  return bestWeapon({ ...seen, items: guns }) ?? bestWeapon(seen);
}

/** How long someone would last and how much they would deal out, by the look of them. */
function strengthOf(contestant: Contestant, weapon: ItemType | null, skill: number): number {
  const { slowedDamagePercent, damagePercentPerSkill } = FIGHTING;
  const able = 100 - slowedDamagePercent * slowdown(contestant) + damagePercentPerSkill * (skill - 5);
  return worth(contestant.items, weapon) * able * contestant.health;
}

/** How many times stronger they seem to be than the other, in doublings. Nobody can see skill, or whether a gun is loaded. */
export function advantageOver(me: Contestant, other: Contestant, mine = bestWeapon(me), theirs = bestWeapon(asSeenBy(me, other))): number {
  const ratio = strengthOf(me, mine, me.stats.fighting) / strengthOf(asSeenBy(me, other), theirs, 5);
  return Math.log2(ratio);
}

export const within = (value: number, most: number): number => Math.min(most, Math.max(-most, value));

const hasTie = (me: Npc, id: ContestantId) => me.ties.filter((tie) => tie.with === id);

/** What they hold against each other, or like. Being afraid is no reason to attack. */
export const fromHostility = (me: Npc, other: Contestant, now: number): Factor[] =>
  fromFeelings(me, [other], now)
    .filter(({ reason }) => reason.type !== 'feeling' || reason.feeling !== 'fear')
    .map(({ points, reason }) => ({ points: (-points * RULES.feelingPercent) / 100, reason }));

/** Only one can live. */
export const fromTime = (me: Npc, now: number, byDay: readonly number[]): Factor => ({
  points: (byDay[clockAt(now).day - 1] ?? 0) * nervesOf(me),
  reason: because('days-running-out'),
});

export const situation = (points: number, kind: Situation, about: ContestantId): Factor =>
  ({ points, reason: because(kind, about) });

/** Whether a place is so close to the base that everyone who leaves it can see. */
export function isAtBase({ sites }: GameState, position: Position): boolean {
  const base = sites.find(({ kind }) => kind === 'base');
  return base !== undefined && distance(base.position, position) <= CONFIG.encounters.baseRange;
}

/** Whether to attack someone they have noticed. `more` is what else they have to go by. */
export function weighAttacking(state: GameState, me: Npc, other: Contestant, more: readonly Factor[] = []): Verdict {
  if (me.isKiller) return weighKilling(state, me, other);
  const { value } = me.mind;
  if (value === 'no-killing') return refusal({ type: 'value', value });
  return judge([...more, ...attackFactors(state, me, other)]);
}

/** Something they would not do for anything. */
export const refusal = (reason: Reason): Verdict => ({ score: Number.NEGATIVE_INFINITY, isYes: false, reasons: [reason] });

/** Whether someone's goal is about this person. While they recover from what was done to them, revenge has to wait. */
export function isAbout({ goal, revenge }: Pick<Npc['mind'], 'goal' | 'revenge'>, id: ContestantId): boolean {
  if (goal.target !== id) return false;
  return goal.kind === 'protect' || (goal.kind === 'score' && revenge?.stage !== 'recovering');
}

/** Whether nothing that others did to them can turn them against this person. */
const isPrecious = (me: Npc, id: ContestantId): boolean =>
  areKin(me, id) || (me.mind.goal.kind === 'protect' && me.mind.goal.target === id);

/** Everything about someone that speaks for or against attacking them. */
export function attackFactors(state: GameState, me: Npc, other: Contestant): Factor[] {
  const { mind } = me;
  const { value, goal, outlook } = mind;
  const rules = RULES.attack;
  const { time } = state;
  const isAboutThem = isAbout(mind, other.id);
  const goalPoints = isAboutThem ? rules.target[goal.kind as 'score' | 'protect'] : rules.goals[goal.kind];
  const edge = within(advantageOver(me, other) * rules.perDoubling, rules.mostFromStrength);
  const factors: Factor[] = [
    situation(rules.reluctance, 'no-harm-in-it', other.id),
    fromTrait(mind, 'bold', rules.boldPercent),
    fromTrait(mind, 'generous', rules.generousPercent),
    fromTrait(mind, 'honest', rules.honestPercent),
    fromTrait(mind, 'trusting', rules.trustingPercent),
    { points: value === 'no-killing' ? 0 : rules.values[value], reason: { type: 'value', value } },
    { points: goalPoints, reason: { type: 'goal', goal: goal.kind, target: goal.target } },
    { points: rules.outlook[outlook], reason: { type: 'outlook', outlook } },
    ...fromHostility(me, other, time),
    ...(isPrecious(me, other.id) ? [] : [fromHardening(mind, time)]),
    situation(edge, edge > 0 ? 'easy-target' : 'outmatched', other.id),
    ...hasTie(me, other.id).map(({ kind }) =>
      situation(rules.ties[kind], rules.ties[kind] > 0 ? 'bad-blood' : 'familiar-face', other.id)),
    ...companionsInSight(state, other.id).map((one) => situation(rules.companion, 'outmatched', one.id)),
    ...matesNearby(state, me.id)
      .filter((one) => !isAsleep(one))
      .map((one) => situation(rules.ownCompanion, 'strength-in-numbers', one.id)),
  ];
  if (foodOf(me) === 0) factors.push({ points: rules.noFood, reason: { type: 'need', need: 'no-food' } });
  if (isHungry(me, time)) factors.push({ points: rules.hungry, reason: { type: 'need', need: 'hungry' } });
  if (isAsleep(other)) factors.push(situation(rules.asleep, 'asleep', other.id));
  if (isAtBase(state, other.position)) factors.push(situation(rules.crowd, 'outmatched', other.id));
  return factors;
}

export const targetPoints = (me: Npc, other: Contestant, rules: { score: number; protect: number }): number | null => {
  return isAbout(me.mind, other.id) ? rules[me.mind.goal.kind as 'score' | 'protect'] : null;
};

/** How much health someone has lost below the point where it begins to matter, as a percentage. */
export const lossOf = ({ health, maxHealth }: Contestant): number =>
  Math.max(0, RULES.stop.hurtBelow - (100 * health) / maxHealth);

/** Whether they have had enough of a fight. `other` is whom they are up against. */
export function weighStopping(me: Npc, other: Contestant, fight: Fight, now: number, more: readonly Factor[] = []): Verdict {
  if (me.isKiller) return weighBreakingOff(me, other);
  const { mind } = me;
  const { value, goal, outlook } = mind;
  const rules = RULES.stop;
  const side = sideOf(fight, me.id);
  const edge = advantageOver(me, other, handOf(fight, me.id), handOf(fight, other.id));
  const danger = within(-edge * rules.perDoubling, rules.mostFromStrength);
  const lost = lossOf(me);
  return judge([
    ...more,
    ...fromCompany(me, fight),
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
    fromTime(me, now, rules.byDay),
    ...fromHostility(me, other, now).map(({ points, reason }) => ({ points: -points, reason })),
  ]);
}

/** What it does to someone the fight began with to have others in it. */
function fromCompany(me: Npc, fight: Fight): Factor[] {
  if (!fight.melee) return [];
  const { perPerson, companionDown } = RULES.company.stop;
  const side = sideOf(fight, me.id);
  const down = fight.melee.people.filter((one) => one.side === side && one.id !== me.id && one.out !== null);
  return [
    fromNumbers(fight, me.id, perPerson),
    ...down.map(({ id }) => situation(companionDown, 'companion-down', id)),
  ];
}

/** `points` for each person more on their own side. */
export function fromNumbers(fight: Fight, id: ContestantId, points: number): Factor {
  const odds = oddsIn(fight, id);
  return { points: points * odds, reason: because(odds > 0 ? 'strength-in-numbers' : 'outnumbered') };
}

/** How many more people are fighting on someone's own side than on the other, counting them in. */
function oddsIn(fight: Fight, id: ContestantId): number {
  const count = (ids: readonly ContestantId[]) => ids.filter((one) => isActive(fight, one)).length;
  return 1 + count(matesOf(fight, id)) - count(foesOf(fight, id));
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
  if (me.isKiller) return refusal(because('out-to-kill', me.id));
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
    ...(sideOf(fight, me.id) === 1 ? [situation(rules.wasAttacked, 'was-attacked', other.id)] : []),
  ]);
}
