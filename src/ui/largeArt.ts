import { lookOf, type LargeKind, type LargeLook, type PlaceKind, type SiteKind } from '../sim/index.ts';
import { perLargeKind } from './largeWords.ts';
import { SCENERY, type Sprite } from './sprites.ts';

/**
 * How each look of a large place is shown from outside. Within, it is in `crawl/art.ts`, the sight of it close
 * by in `closeUps.ts`, and its music in `main.ts`.
 */

export interface LargeArt {
  /** On the island. */
  sprite: Sprite;
  /** On the map. */
  icon: readonly string[];
  /** How far around it nothing grows or rises that could hide it, in tiles each way. */
  cleared: number;
  /** Where its name goes while looking around. A sign above could hide what it is known by. */
  sign: 'above' | 'below';
  /** Whose music plays within. */
  music: LargeLook;
}

export const LARGE_ART: Readonly<Record<LargeLook, LargeArt>> = {
  hospital: {
    sprite: SCENERY.hospital,
    icon: ['#######', '###.###', '###.###', '#.....#', '###.###', '###.###', '#######'],
    cleared: 2,
    // Above, it would hide the red cross.
    sign: 'below',
    music: 'hospital',
  },
  mine: {
    sprite: SCENERY.mine,
    // Crossed picks.
    icon: ['.#####.', '#..#..#', '...#...', '...#...', '..###..', '.##.##.', '##...##'],
    cleared: 2,
    sign: 'below',
    music: 'hospital',
  },
  'power-station': {
    sprite: SCENERY['power-station'],
    // A flash of electricity.
    icon: ['....##.', '...##..', '..##...', '.#####.', '...##..', '..##...', '.##....'],
    cleared: 2,
    sign: 'below',
    music: 'hospital',
  },
  lighthouse: {
    sprite: SCENERY.lighthouse,
    // A tower with its beams.
    icon: ['#.###.#', '..###..', '#.###.#', '..#.#..', '..###..', '..#.#..', '.#####.'],
    cleared: 2,
    sign: 'below',
    music: 'hospital',
  },
};

/** Null for everything that is not a large place. */
export const largeArt = (kind: SiteKind | PlaceKind): LargeArt | null => {
  const look = lookOf(kind);
  return look && LARGE_ART[look];
};

/** One entry for each large place, to go into a table that also has other places. */
export const perLargeArt = <T>(pick: (art: LargeArt) => T): Record<LargeKind, T> =>
  perLargeKind((kind) => pick(LARGE_ART[lookOf(kind) as LargeLook]));
