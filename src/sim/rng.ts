/**
 * Seeded generator (sfc32). The state is plain data so it can live inside the game state.
 * Functions advance the `Rng` they are given in place: copy it first to keep the original.
 */
export interface Rng {
  a: number;
  b: number;
  c: number;
  d: number;
}

/** Separate streams keep, say, map generation unaffected by changes to other seeded setup. */
export const RNG_STREAM = {
  play: 0,
  map: 1,
  setup: 2,
  cast: 3,
  spectator: 4,
  siteLayout: 5,
  siteContents: 6,
  tileLayout: 7,
  wildFood: 8,
  impressions: 9,
  pasts: 10,
  scenarios: 11,
  silences: 12,
  largeSite: 13,
  radars: 14,
  largeLoot: 15,
  bandages: 16,
  killers: 17,
  ammunition: 18,
  largeTexts: 19,
  largeKeys: 20,
  collarCode: 21,
  codePartTexts: 22,
  collarTool: 23,
  soldiers: 24,
  boatBattery: 25,
  boatFuel: 26,
  lastArea: 27,
  closingOrder: 28,
  siteNoticeability: 29,
  smallScene: 30,
} as const;

const WARM_UP_ROUNDS = 15;

export function isValidSeed(seed: number): boolean {
  return Number.isInteger(seed) && seed >= 0 && seed <= 0xffffffff;
}

export function createRng(seed: number, stream: number): Rng {
  if (!isValidSeed(seed)) throw new RangeError(`Seed must be a 32-bit unsigned integer: ${seed}`);
  const rng: Rng = { a: seed, b: stream, c: 0x9e3779b9, d: 1 };
  for (let i = 0; i < WARM_UP_ROUNDS; i++) nextUint32(rng);
  return rng;
}

/** A generator for one particular thing, such as a tile. The same keys always give the same one. */
export function deriveRng(seed: number, stream: number, ...keys: number[]): Rng {
  const rng = createRng(seed, stream);
  for (const key of keys) {
    rng.a = (rng.a ^ key) >>> 0;
    for (let i = 0; i < WARM_UP_ROUNDS; i++) nextUint32(rng);
  }
  return rng;
}

export function nextUint32(rng: Rng): number {
  const result = (rng.a + rng.b + rng.d) >>> 0;
  rng.d = (rng.d + 1) >>> 0;
  rng.a = (rng.b ^ (rng.b >>> 9)) >>> 0;
  rng.b = (rng.c + (rng.c << 3)) >>> 0;
  rng.c = (((rng.c << 21) | (rng.c >>> 11)) + result) >>> 0;
  return result;
}

/** Uniform integer in [0, bound). */
export function nextInt(rng: Rng, bound: number): number {
  if (!Number.isInteger(bound) || bound < 1 || bound > 0x100000000) {
    throw new RangeError(`Bound must be an integer from 1 to 2^32: ${bound}`);
  }
  // Reject the uneven tail so every result is equally likely.
  const limit = 0x100000000 - (0x100000000 % bound);
  let value = nextUint32(rng);
  while (value >= limit) value = nextUint32(rng);
  return value % bound;
}

/** Uniform integer from `min` to `max`, both included. */
export function between(rng: Rng, min: number, max: number): number {
  return min + nextInt(rng, max - min + 1);
}

/** Uniform float in [0, 1). */
export function nextFloat(rng: Rng): number {
  return nextUint32(rng) / 0x100000000;
}

/** Fisher-Yates, in place. */
export function shuffle<T>(rng: Rng, items: T[]): void {
  for (let i = items.length - 1; i > 0; i--) {
    const j = nextInt(rng, i + 1);
    [items[i], items[j]] = [items[j] as T, items[i] as T];
  }
}
