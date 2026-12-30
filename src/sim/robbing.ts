import { required } from './assert.ts';
import { handOver, moveItem, someone } from './blows.ts';
import { CONFIG } from './config.ts';
import { foodOf } from './factors.ts';
import { rethinkGoal, undergo } from './lives.ts';
import type { ContestantId, DraftState, Item, ItemType } from './types.ts';
import { itemInHand } from './violence.ts';

/** Someone hands over what was demanded of them by threat. They won't forget it. */

export function giveUpFood(draft: DraftState, from: ContestantId, to: ContestantId): Item[] {
  const count = Math.ceil((foodOf(someone(draft, from)) * CONFIG.threats.foodSharePercent) / 100);
  const items = Array.from({ length: count }, () => handOver(draft, from, to));
  undergo(draft, from, 'robbed-by', to);
  rethinkGoal(draft, from, 'robbed-by', to);
  return items;
}

export function giveUpWeapon(draft: DraftState, from: ContestantId, to: ContestantId, weapon: ItemType | null): Item {
  const { items } = someone(draft, from);
  const item = required(itemInHand(items, weapon), `Contestant ${from} has no ${weapon} to give up`);
  const given = moveItem(draft, from, to, items.indexOf(item));
  undergo(draft, from, 'robbed-by', to);
  return given;
}
