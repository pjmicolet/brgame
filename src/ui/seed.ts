import { isValidSeed } from '../sim/index.ts';

/** The seed given in the page address (`?seed=123`), or a random one if there is none usable. */
export function chooseSeed(search: string): number {
  const given = new URLSearchParams(search).get('seed')?.trim() ?? '';
  const seed = Number(given);
  if (given !== '' && isValidSeed(seed)) return seed;
  return randomSeed();
}

export const randomSeed = (): number => crypto.getRandomValues(new Uint32Array(1))[0] as number;

/** The page address with a seed in it, so that loading it again gives the same island. */
export function withSeed(search: string, seed: number): string {
  const query = new URLSearchParams(search);
  query.set('seed', String(seed));
  return `?${query}`;
}

/** Number of contestants asked for in the page address (`?contestants=5`), for trying things out. */
export function chooseContestants(search: string): number | null {
  const count = Number(new URLSearchParams(search).get('contestants'));
  return Number.isInteger(count) && count > 0 ? count : null;
}
