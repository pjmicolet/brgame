import { CONFIG } from './config.ts';
import { nextInt, RNG_STREAM, type Rng } from './rng.ts';
import type { ContestantId, EscapeItemType, Item, ItemKind, GunType, ItemType, MedicineType } from './types.ts';

/** Ammunition is made with a number of rounds, by `createAmmunition`, and keys for a place, by `createKeys`. */
export type PlainItemType = Exclude<ItemType, 'ammunition' | 'keys'>;

const KINDS: Readonly<Record<PlainItemType, ItemKind>> = {
  bread: 'food',
  'tinned-food': 'food',
  fruit: 'food',
  'wild-plants': 'food',
  pistol: 'weapon',
  automatic: 'weapon',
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
  'collar-tool': 'tool',
  'boat-battery': 'tool',
  'boat-fuel': 'tool',
  bandages: 'medicine',
  'medicine-kit': 'medicine',
};

/** The value may come from anywhere. */
export const isPlainItem = (type: unknown): type is PlainItemType => typeof type === 'string' && Object.hasOwn(KINDS, type);

/** What decides where each of them is. */
export const ESCAPE_ITEM_STREAMS: Readonly<Record<EscapeItemType, number>> = {
  'collar-tool': RNG_STREAM.collarTool,
  'boat-battery': RNG_STREAM.boatBattery,
  'boat-fuel': RNG_STREAM.boatFuel,
};

export const isEscapeItem = (type: ItemType): type is EscapeItemType => Object.hasOwn(ESCAPE_ITEM_STREAMS, type);

/** The value may come from anywhere. */
export const isMedicine = (type: unknown): type is MedicineType =>
  typeof type === 'string' && Object.hasOwn(CONFIG.medicine, type);

type Shooter = keyof typeof CONFIG.fighting.shots;

/** Whether it fires shots, as guns and crossbows do. */
export const isShooter = (type: ItemType | null): type is Shooter =>
  type !== null && Object.hasOwn(CONFIG.fighting.shots, type);

/** The value may come from anywhere. */
export const isGun = (type: unknown): type is GunType =>
  typeof type === 'string' && Object.hasOwn(CONFIG.fighting.guns, type);

/** `owner` is whose starting bag it came from. Things found on the island have none. */
export function createItem(type: PlainItemType, owner: ContestantId | null = null): Item {
  const loaded = isShooter(type) ? { shots: CONFIG.fighting.shots[type] } : {};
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
