import { slowdown } from './condition.ts';
import { CONFIG } from './config.ts';
import { between, nextInt } from './rng.ts';
import type { Contestant, ContestantId, DraftState, Fight, Item, ItemType } from './types.ts';
import { itemInHand, profileOf } from './violence.ts';

/** What happens when someone strikes, runs or hands something over, in any fight. */

const RULES = CONFIG.fighting;

const limit = (value: number, { least, most }: { least: number; most: number }): number =>
  Math.min(most, Math.max(least, value));

export const someone = (draft: DraftState, id: ContestantId): Contestant => draft.contestants[id] as Contestant;

export interface Blow {
  weapon: ItemType | null;
  result: 'missed' | 'light' | 'solid' | 'heavy';
  damage: number;
  isEmpty: boolean;
  /** It hit someone who was not aware of whoever struck it. */
  isCritical?: true;
}

/** A first blow that the other cannot answer: `critical` if they were unaware, `free` if they were run down. */
export type FirstBlow = 'free' | 'critical';

export function firstBlowOf({ turns, isSurprise, isRunDown }: Fight): FirstBlow | null {
  if (turns > 0 || !isSurprise) return null;
  return isRunDown ? 'free' : 'critical';
}

/** Work out a blow, using up a shot if it was one. Taking off the damage is left to the caller. */
export function strike(draft: DraftState, by: ContestantId, foe: ContestantId, weapon: ItemType | null, firstBlow: FirstBlow | null): Blow {
  const me = someone(draft, by);
  const victim = someone(draft, foe);
  const { hit, damage } = profileOf(me.items, weapon);
  const item = itemInHand(me.items, weapon);
  const isShot = item?.shots !== undefined && item.shots > 0;
  if (item && isShot) {
    const fired = { ...item, shots: (item.shots ?? 0) - 1 };
    draft.contestants[by] = { ...me, items: me.items.map((one) => (one === item ? fired : one)) };
  }
  const isEmpty = isShot && item.shots === 1;

  const { hitPerSkill, slowedHit, surpriseHit, hitOdds, spreadPercent, damagePercentPerSkill, slowedDamagePercent } = RULES;
  const weakness = slowdown(me);
  const odds =
    hit + hitPerSkill * (me.stats.fighting - victim.stats.fighting) - slowedHit * weakness + (firstBlow ? surpriseHit : 0);
  if (nextInt(draft.rng, 100) >= limit(odds, hitOdds)) return { weapon, result: 'missed', damage: 0, isEmpty };

  const skill = 100 + damagePercentPerSkill * (me.stats.fighting - 5) - slowedDamagePercent * weakness;
  const luck = between(draft.rng, 100 - spreadPercent, 100 + spreadPercent);
  const isCritical = firstBlow === 'critical';
  const { damagePercent, mostDamagePercent } = isCritical ? RULES.critical : { damagePercent: 100, mostDamagePercent: RULES.mostDamagePercent };
  const most = Math.floor((victim.maxHealth * mostDamagePercent) / 100);
  const dealt = Math.min(most, Math.max(1, Math.round((damage * damagePercent * skill * luck) / 1_000_000)));
  const share = (100 * dealt) / victim.maxHealth;
  const result = share >= RULES.heavyFromPercent ? 'heavy' : share >= RULES.solidFromPercent ? 'solid' : 'light';
  return { weapon, result, damage: dealt, isEmpty, ...(isCritical && { isCritical }) };
}

/** The chance in percent that someone gets away from whoever is after them. */
export function escapeOdds(me: Contestant, chaser: Contestant): number {
  const { flee } = RULES;
  return limit(flee.percent + flee.slowedPercent * (slowdown(chaser) - slowdown(me)), flee);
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
