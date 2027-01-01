import { deriveRng, RNG_STREAM, type Rng } from './rng.ts';

const STREAMS = { people: 0, pasts: 1, families: 2, sites: 3, places: 4 } as const;

/** With an `id`, one for each person or site, so that changing one in a scene leaves what is drawn for the others as it was. */
export const sceneRng = (seed: number, what: keyof typeof STREAMS, id = 0): Rng =>
  deriveRng(seed, RNG_STREAM.smallScene, STREAMS[what], id);
