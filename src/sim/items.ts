import { nextInt, type Rng } from './rng.ts';
import type { ContestantId, Item, ItemKind, ItemType } from './types.ts';

const KINDS: Readonly<Record<ItemType, ItemKind>> = {
  bread: 'food',
  'tinned-food': 'food',
  fruit: 'food',
  'wild-plants': 'food',
  gun: 'weapon',
  crossbow: 'weapon',
  axe: 'weapon',
  sickle: 'weapon',
  knife: 'weapon',
  bat: 'weapon',
  'frying-pan': 'weapon',
  fork: 'weapon',
  'pot-lid': 'weapon',
  binoculars: 'tool',
  torch: 'tool',
  rope: 'tool',
  whistle: 'tool',
};

/** `owner` is whose starting bag it came from. Things found on the island have none. */
export function createItem(type: ItemType, owner: ContestantId | null = null): Item {
  return { kind: KINDS[type], type, owner };
}

export type WeightedItems = readonly { type: ItemType; weight: number }[];

/** Pick one type at random. Twice the weight is twice as likely. */
export function drawWeighted(rng: Rng, table: WeightedItems): ItemType {
  let roll = nextInt(rng, table.reduce((sum, { weight }) => sum + weight, 0));
  for (const { type, weight } of table) {
    if (roll < weight) return type;
    roll -= weight;
  }
  throw new Error('Empty item table');
}
