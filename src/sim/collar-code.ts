import { LARGE_PLACES, largeKinds } from './large-places.ts';
import { createRng, nextInt, RNG_STREAM, shuffle } from './rng.ts';
import type { CodePart } from './types.ts';

/** The code that opens every collar of a run, in order. Not for the UI, which has `trailView`. */
export function collarCode(seed: number): CodePart[] {
  const rng = createRng(seed, RNG_STREAM.collarCode);
  const places = largeKinds().filter((kind) => LARGE_PLACES[kind].texts.all.some(({ tells }) => tells === 'code-part'));
  shuffle(rng, places);
  return places.map((place, i) => ({ place, position: i + 1, digit: nextInt(rng, 10) }));
}
