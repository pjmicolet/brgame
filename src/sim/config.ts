/** Every tunable number in the sim. Values marked "placeholder" are not in doc/design.md. */
export const CONFIG = {
  time: {
    /** One tick is one second, so a single step (1/8 hour) is a whole number of ticks. */
    ticksPerHour: 3600,
    hoursPerDay: 24,
  },
  actions: {
    restHours: 1,
  },
  map: {
    /** Quadrants along each side of the island. */
    quadrants: 8,
    /** Tiles along each side of a quadrant. */
    quadrantTiles: 16,
    /** Tiles at the outer edge that are always sea. */
    seaBorder: 2,
    /** Placeholder: share of all tiles that start as land, before stray islets are removed. */
    landShare: 0.55,
    /** Placeholder: share of land, from the top down, that is impassable mountain. */
    mountainShare: 0.05,
    /** Placeholder: share of land, below the mountains, that is hills. */
    hillShare: 0.15,
    /** Placeholder: share of land wet enough for forest. */
    forestShare: 0.35,
    /** Placeholder: tiles between noise lattice points, coarsest first. */
    noiseScales: [32, 16, 8],
    /** Placeholder: how strongly land gathers in the middle of the map. */
    centrePull: 1.2,
  },
  sites: {
    /** Placeholder: how many of each site are placed. */
    counts: { lot: 24, cache: 16, food: 40 },
    /** Placeholder: preferred least walking-grid distance between any two sites. */
    spacing: 6,
    /** Placeholder: items in each lot, inclusive. Each is food or a weapon. */
    lotItems: { min: 1, max: 3 },
    /** Placeholder: chance in percent that a lot item is food rather than a weapon. */
    lotFoodPercent: 80,
    /** Placeholder: weapons in each cache, inclusive. */
    cacheItems: { min: 1, max: 2 },
    /** Placeholder: food in each food source, inclusive. */
    foodItems: { min: 1, max: 3 },
  },
  contestant: {
    /** Placeholder: same for everyone until stat and age assignment is designed. */
    maxHealth: 100,
    /** Placeholder: neutral value for every stat. */
    stat: 5,
  },
} as const;
