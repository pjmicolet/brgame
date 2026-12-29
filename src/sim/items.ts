import { CONFIG } from './config.ts';
import { nextInt, type Rng } from './rng.ts';
import type { ContestantId, Item, ItemKind, ItemType, MedicineType } from './types.ts';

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
  radar: 'tool',
  bandages: 'medicine',
  'medicine-kit': 'medicine',
};

/** The value may come from anywhere. */
export const isMedicine = (type: unknown): type is MedicineType =>
  typeof type === 'string' && Object.hasOwn(CONFIG.medicine, type);

/** `owner` is whose starting bag it came from. Things found on the island have none. */
export function createItem(type: ItemType, owner: ContestantId | null = null): Item {
  const { shots } = CONFIG.fighting;
  const loaded = type === 'gun' || type === 'crossbow' ? { shots: shots[type] } : {};
  return { kind: KINDS[type], type, ...loaded, owner };
}

export type Weighted<T> = readonly { type: T; weight: number }[];

/** Pick one type at random. Twice the weight is twice as likely. */
export function drawWeighted<T>(rng: Rng, table: Weighted<T>): T {
  let roll = nextInt(rng, table.reduce((sum, { weight }) => sum + weight, 0));
  for (const { type, weight } of table) {
    if (roll < weight) return type;
    roll -= weight;
  }
  throw new Error('Empty table');
}
