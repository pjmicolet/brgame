const LARGEST_SEED = 0xffffffff;

/** The seed given in the page address (`?seed=123`), or a random one if there is none usable. */
export function chooseSeed(search: string): number {
  const given = new URLSearchParams(search).get('seed')?.trim() ?? '';
  const seed = Number(given);
  if (/^\d+$/.test(given) && seed <= LARGEST_SEED) return seed;
  return crypto.getRandomValues(new Uint32Array(1))[0] as number;
}
