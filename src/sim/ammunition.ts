import { CONFIG } from './config.ts';
import { isGun } from './items.ts';
import type { AmmunitionView, GameState, GunType, Item, LoadableGun } from './types.ts';

export const createAmmunition = (rounds: number): Item => ({ kind: 'tool', type: 'ammunition', rounds, owner: null });

export const roundsIn = (items: readonly Item[]): number => items.reduce((sum, { rounds = 0 }) => sum + rounds, 0);

const shotsMissing = ({ type, shots = 0 }: Item): number => (isGun(type) ? CONFIG.fighting.shots[type] - shots : 0);

/** Of several guns of a kind, the one that is loaded first. */
const gunToLoad = (items: readonly Item[], gun: GunType): Item | undefined =>
  items.find((item) => item.type === gun && shotsMissing(item) > 0);

/** Why they cannot load a gun of this type, or null if they can. */
export function checkLoading(items: readonly Item[], gun: GunType): 'no-gun' | 'gun-full' | 'no-ammunition' | null {
  if (!items.some(({ type }) => type === gun)) return 'no-gun';
  if (!gunToLoad(items, gun)) return 'gun-full';
  return roundsIn(items) > 0 ? null : 'no-ammunition';
}

export function loadableGuns(items: readonly Item[]): LoadableGun[] {
  const types = [...new Set(items.map(({ type }) => type).filter(isGun))];
  return types
    .filter((gun) => checkLoading(items, gun) === null)
    .map((gun) => ({ gun, shots: gunToLoad(items, gun)?.shots ?? 0, capacity: CONFIG.fighting.shots[gun] }));
}

/** What they carry once the gun is as full as their rounds allow, or null if it could not be loaded. */
export function loadGun(items: readonly Item[], gun: GunType): { items: Item[]; rounds: number; shots: number } | null {
  const chosen = gunToLoad(items, gun);
  const rounds = chosen ? Math.min(shotsMissing(chosen), roundsIn(items)) : 0;
  if (!chosen || rounds === 0) return null;
  const shots = (chosen.shots ?? 0) + rounds;
  const loaded = items.map((item) => (item === chosen ? { ...item, shots } : item));
  return { items: withoutRounds(loaded, rounds), rounds, shots };
}

function withoutRounds(items: readonly Item[], count: number): Item[] {
  let left = count;
  return items.flatMap((item) => {
    if (item.rounds === undefined) return [item];
    const used = Math.min(left, item.rounds);
    left -= used;
    return used < item.rounds ? [{ ...item, rounds: item.rounds - used }] : [];
  });
}

/** The player's rounds, and the guns they can load now with `load-gun`. None during an encounter. */
export function ammunitionView({ contestants, playerId, encounter }: GameState): AmmunitionView {
  const items = contestants[playerId]?.items ?? [];
  return { rounds: roundsIn(items), loadable: encounter ? [] : loadableGuns(items) };
}
