import { slowdown } from './condition.ts';
import { CONFIG } from './config.ts';
import { npcOf } from './factors.ts';
import { noticeLoaded } from './gun-looks.ts';
import { isGun } from './items.ts';
import { undergo } from './lives.ts';
import { between, nextInt, type Rng } from './rng.ts';
import type { Contestant, ContestantId, DraftState, Fight, GameState, Item, ItemType } from './types.ts';
import { drawKillers } from './prowling.ts';
import { itemInHand, profileOf } from './violence.ts';

/** What happens when someone strikes, runs or hands something over, in any fight. */

const RULES = CONFIG.fighting;

const limit = (value: number, { least, most }: { least: number; most: number }): number =>
  Math.min(most, Math.max(least, value));

export const someone = (state: GameState, id: ContestantId): Contestant => state.contestants[id] as Contestant;

export interface Blow {
  weapon: ItemType | null;
  result: 'missed' | 'light' | 'solid' | 'heavy';
  damage: number;
  isEmpty: boolean;
  isCritical?: true;
  /** Only there for a burst: how many of its bullets hit. */
  hits?: number;
}

/**
 * A first blow that the other cannot answer: `critical` if they were unaware, `free` if they
 * were run down, `asleep` if it comes from a companion they slept beside.
 */
export type FirstBlow = 'free' | 'critical' | 'asleep';

export function firstBlowOf({ turns, isSurprise, isRunDown }: Fight): Exclude<FirstBlow, 'asleep'> | null {
  if (turns > 0 || !isSurprise) return null;
  return isRunDown ? 'free' : 'critical';
}

/** Work out a blow or a burst, using up any shots fired. Taking off the damage is left to the caller. */
export function strike(draft: DraftState, by: ContestantId, foe: ContestantId, weapon: ItemType | null, firstBlow: FirstBlow | null): Blow {
  const me = someone(draft, by);
  const shotsLeft = fire(draft, by, weapon, profileOf(me.items, weapon).tries);
  if (isGun(weapon) && shotsLeft) noticeLoaded(draft, foe, by);
  if (isGun(weapon) && !shotsLeft) noticeEmpty(draft, foe, by);
  return land(draft.rng, me, someone(draft, foe), weapon, shotsLeft, firstBlow);
}

type Target = Pick<Contestant, 'maxHealth'> & { stats: Pick<Contestant['stats'], 'fighting'> };

/** What a blow or a burst does to anyone, soldiers included. `me` still has the shots that were fired, and `shotsLeft` is from `fire`. */
export function land(rng: Rng, me: Contestant, victim: Target, weapon: ItemType | null, shotsLeft: number | null, firstBlow: FirstBlow | null): Blow {
  const { tries, criticalPercent, ...usual } = profileOf(me.items, weapon);
  const odds = hitOddsOf(me, victim, usual.hit, firstBlow);
  const chance = firstBlow === 'critical' || firstBlow === 'asleep' ? 100 : criticalPercent;
  const criticalDamage = firstBlow === 'asleep' ? RULES.asleep.damagePercent : RULES.critical.damagePercent;
  const hits = Array.from({ length: tries }, () => rollHit(rng, odds, usual.damage * skillPercent(me), chance, criticalDamage)).filter((hit) => hit !== null);

  const isEmpty = shotsLeft === 0;
  const burst = tries > 1 ? { hits: hits.length } : {};
  if (hits.length === 0) return { weapon, result: 'missed', damage: 0, isEmpty, ...burst };

  const isCritical = hits.some((hit) => hit.isCritical);
  const isShotFromGun = isGun(weapon) && shotsLeft !== null;
  const most = firstBlow === 'asleep' ? Number.POSITIVE_INFINITY : Math.floor((victim.maxHealth * mostPercent(isShotFromGun, isCritical)) / 100);
  const dealt = Math.min(most, hits.reduce((sum, hit) => sum + hit.damage, 0));
  const share = (100 * dealt) / victim.maxHealth;
  const result = share >= RULES.heavyFromPercent ? 'heavy' : share >= RULES.solidFromPercent ? 'solid' : 'light';
  return { weapon, result, damage: dealt, isEmpty, ...(isCritical && { isCritical }), ...burst };
}

/** Use up shots, and say how many are left. Null if there were none to fire. */
export function fire(draft: DraftState, by: ContestantId, weapon: ItemType | null, count: number): number | null {
  const me = someone(draft, by);
  const item = itemInHand(me.items, weapon);
  if (!item?.shots) return null;
  const shots = item.shots - count;
  draft.contestants[by] = { ...me, items: me.items.map((one) => (one === item ? { ...item, shots } : one)) };
  if (isGun(weapon)) drawKillers(draft, by);
  return shots;
}

function hitOddsOf(me: Contestant, victim: Target, usual: number, firstBlow: FirstBlow | null): number {
  if (firstBlow === 'asleep') return RULES.asleep.hit;
  const { hitPerSkill, slowedHit, surpriseHit, hitOdds } = RULES;
  const fromSkill = hitPerSkill * (me.stats.fighting - victim.stats.fighting);
  return limit(usual + fromSkill - slowedHit * slowdown(me) + (firstBlow ? surpriseHit : 0), hitOdds);
}

const skillPercent = (me: Contestant): number =>
  100 + RULES.damagePercentPerSkill * (me.stats.fighting - 5) - RULES.slowedDamagePercent * slowdown(me);

/** Null for a miss. */
function rollHit(rng: Rng, odds: number, damageInHundredths: number, criticalPercent: number, criticalDamage: number): { damage: number; isCritical: boolean } | null {
  if (nextInt(rng, 100) >= odds) return null;
  const luck = between(rng, 100 - RULES.spreadPercent, 100 + RULES.spreadPercent);
  const isCritical = isLucky(rng, criticalPercent);
  const percent = isCritical ? criticalDamage : 100;
  return { damage: Math.max(1, Math.round((damageInHundredths * percent * luck) / 1_000_000)), isCritical };
}

/** Draws nothing for what is certain either way. */
const isLucky = (rng: Rng, percent: number): boolean =>
  percent >= 100 || (percent > 0 && nextInt(rng, 100) < percent);

function mostPercent(isShotFromGun: boolean, isCritical: boolean): number {
  if (isShotFromGun) return RULES.gunMostDamagePercent;
  return isCritical ? RULES.critical.mostDamagePercent : RULES.mostDamagePercent;
}

/** The chance in percent that someone gets away from whoever is after them in this fight. */
export function escapeOdds({ failedRuns = [] }: Fight, me: Contestant, chaser: Contestant): number {
  const { flee } = RULES;
  const firstTry = limit(flee.percent + flee.slowedPercent * (slowdown(chaser) - slowdown(me)), flee);
  const failedTries = failedRuns.filter((id) => id === me.id).length;
  return Math.min(flee.most, firstTry + flee.perFailedTry * failedTries);
}

/** Move one item of food from one person to another. */
export function handOver(draft: DraftState, from: ContestantId, to: ContestantId): Item {
  const { items } = someone(draft, from);
  const food = items.findIndex(({ kind }) => kind === 'food');
  return moveItem(draft, from, to, food);
}

export function moveItem(draft: DraftState, from: ContestantId, to: ContestantId, index: number): Item {
  const giver = someone(draft, from);
  const taker = someone(draft, to);
  const item = giver.items[index] as Item;
  draft.contestants[from] = { ...giver, items: giver.items.filter((_, i) => i !== index) };
  draft.contestants[to] = { ...taker, items: [...taker.items, item] };
  return item;
}

/** Their gun has clicked in front of someone. */
export function noticeEmpty(draft: DraftState, id: ContestantId, shooter: ContestantId): void {
  if (CONFIG.threats.hidesEmptyGuns && npcOf(draft, id)) undergo(draft, id, 'saw-empty', shooter, { how: 'saw' });
}
