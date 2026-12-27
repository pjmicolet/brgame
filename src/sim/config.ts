/** Every tunable number in the sim. Values marked "placeholder" are not in doc/design.md. */
export const CONFIG = {
  time: {
    /** One tick is one second, so a single step (1/8 hour) is a whole number of ticks. */
    ticksPerHour: 3600,
    hoursPerDay: 24,
    /** Placeholder: hour of the day when the run starts and each new day begins. */
    dawnHour: 6,
    /** Placeholder: hour of the day when night falls. */
    duskHour: 20,
  },
  run: {
    /** Collars detonate at the end of the last day. */
    days: 7,
  },
  start: {
    /** Placeholder: time between one contestant leaving the base and the next. */
    departureGapMinutes: 2,
    /** Placeholder: items of food that each contestant leaves with. */
    food: 2,
  },
  /** Placeholder: chances of each item, relative to the others in the same table. */
  items: {
    /** The one random item that each contestant leaves with. */
    bag: [
      { type: 'gun', weight: 2 },
      { type: 'crossbow', weight: 2 },
      { type: 'axe', weight: 3 },
      { type: 'sickle', weight: 4 },
      { type: 'knife', weight: 5 },
      { type: 'bat', weight: 5 },
      { type: 'frying-pan', weight: 5 },
      { type: 'fork', weight: 5 },
      { type: 'pot-lid', weight: 5 },
      { type: 'binoculars', weight: 2 },
      { type: 'torch', weight: 3 },
      { type: 'rope', weight: 3 },
      { type: 'whistle', weight: 2 },
    ],
    /** Weapons lying around in lots. */
    lot: [
      { type: 'axe', weight: 1 },
      { type: 'sickle', weight: 2 },
      { type: 'knife', weight: 3 },
      { type: 'bat', weight: 3 },
      { type: 'frying-pan', weight: 3 },
    ],
    cache: [
      { type: 'gun', weight: 2 },
      { type: 'crossbow', weight: 3 },
      { type: 'axe', weight: 3 },
      { type: 'knife', weight: 3 },
    ],
  },
  zones: {
    /** Share of land quadrants closed on each day, from day 1. */
    closedPercentByDay: [0, 6, 12, 22, 31, 44, 56],
    /**
     * Placeholder: sleep that must still fit in the day for someone at the slowest speed walking
     * out of a closing zone. In hours at full health, so it takes that person twice as long.
     */
    escapeSleepHours: 8,
    /** Placeholder: full draws to try before settling for fewer zones. */
    drawAttempts: 20,
  },
  actions: {
    walkTilesPerHour: 8,
    searchHours: 1,
    scanHours: 1,
    restHours: 1,
    /** Placeholder. */
    eatHours: 1 / 6,
    /** Placeholder: longest sleep that can be chosen in one action. */
    maxSleepHours: 10,
  },
  injury: {
    /** Placeholder: at or below this percentage of full health, actions take double time. */
    slowestHealthPercent: 10,
  },
  /** The odds and ranges here are at 100% perception. */
  search: {
    /** Placeholder: chance that a search finds one item, if any are left. */
    findPercent: 75,
    /** Placeholder: tiles around the searcher where hidden sites can come to light. */
    nearbyRange: 2,
  },
  scan: {
    /** Placeholder: tiles. */
    range: 8,
    /** Placeholder: chance of finding each hidden site in range. */
    findPercent: 60,
  },
  forage: {
    /** Placeholder: chance that a search finds food. */
    findPercent: { forest: 35, field: 20 },
    /** Placeholder: tiles around a find that are used up along with it. */
    spotRange: 3,
    /** Placeholder: hours before used-up ground has food again. */
    recoveryHours: 48,
  },
  rest: {
    /** Placeholder: health regained per rest, unless starving. */
    healing: 5,
  },
  sleep: {
    /** Placeholder: hours of being awake that one hour of sleep makes up for. */
    recoveryPerHour: 2,
    /** Placeholder: hours awake after which tiredness starts to show. */
    tiredAfterHours: 16,
    /** Placeholder: hours awake after which a contestant collapses asleep. */
    exhaustedAfterHours: 36,
    /** Placeholder: extra time that actions take just before collapsing. */
    tiredSlowdownPercent: 50,
    /**
     * Placeholder: length of a collapse, in hours at full health. Must not exceed
     * `zones.escapeSleepHours`, or someone who collapses could be unable to leave a closing zone.
     */
    collapseHours: 8,
    /** Placeholder: least time that someone woken by an announcement stays up before collapsing. */
    wokenGraceHours: 4,
  },
  hunger: {
    /** Placeholder: hours that a contestant who is completely full lasts. Everyone starts full. */
    fullHours: 24,
    /** Placeholder: hours that one item of food adds, up to being full. */
    hoursPerFood: 10,
    /** Placeholder: after that, hours it takes to lose each point of health. */
    hoursPerHealthLost: 1,
  },
  perception: {
    /** Placeholder: percent at zero Survival. */
    basePercent: 50,
    /** Placeholder: percent added by each point of Survival. */
    percentPerSurvival: 10,
    /** Placeholder: share lost just before collapsing. */
    tiredLossPercent: 50,
    /** Placeholder: share lost at night. */
    nightLossPercent: 40,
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
