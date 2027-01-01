export const time = {
  /** One tick is one second, so a single step (1/8 hour) is a whole number of ticks. */
  ticksPerHour: 3600,
  hoursPerDay: 24,
  /** Placeholder: hour of the day when the run starts and each new day begins. */
  dawnHour: 6,
  /** Placeholder: hour of the day when night falls. */
  duskHour: 20,
} as const;

export const run = {
  /** Collars detonate at the end of the last day. */
  days: 7,
} as const;

export const start = {
  /** Placeholder: time between one contestant leaving the base and the next. */
  departureGapMinutes: 5,
  /** Placeholder: items of food that each contestant leaves with. */
  food: 2,
} as const;

/** Placeholder: chances of each item, relative to the others in the same table. */
export const items = {
  /** The one random item that each contestant leaves with. */
  bag: [
    { type: 'pistol', weight: 3 },
    { type: 'automatic', weight: 1 },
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
    { type: 'pistol', weight: 3 },
    { type: 'automatic', weight: 1 },
    { type: 'crossbow', weight: 3 },
    { type: 'axe', weight: 3 },
    { type: 'knife', weight: 3 },
  ],
} as const;

export const zones = {
  /** Share of land quadrants closed on each day, from day 1. */
  closedPercentByDay: [0, 6, 12, 22, 31, 44, 56],
  /**
   * Placeholder: sleep that must still fit in the day for someone at the slowest speed walking
   * out of a closing zone. In hours at full health, so it takes that person twice as long.
   */
  escapeSleepHours: 8,
  /** To tune: how many areas around the middle of the island can be the one that the land closes in on. */
  lastAreaChoices: 9,
  pull: {
    /** To tune: how many areas nearer one can lie and still close before another, by chance. Less is a stronger pull. */
    wobbleAreas: 2,
    /** To tune: how likely an area is to close at any time, however far it is. */
    strayPercent: 10,
  },
  /** Areas with a large place never close on the days up to this one, so that all of them can be visited in one run. */
  largePlaceOpenDays: 5,
} as const;

/** The odds and ranges in this block and the next two are at 100% perception. */
export const locations = {
  /** Placeholder: to go in or out, or from one room to another. */
  moveMinutes: 1,
  /** To walk one tile inside a large place. */
  stepSeconds: 10,
  /** Placeholder: to open one thing and look through it. */
  inspectMinutes: 10,
  /** Placeholder: rooms in a building, inclusive. */
  rooms: { min: 1, max: 4 },
  /** Placeholder: things in each room, and in an outdoor place, inclusive. */
  thingsPerRoom: { min: 4, max: 5 },
  thingsOutdoors: { min: 5, max: 7 },
  /** Placeholder: chance that a room has a window or back door to get out by. */
  secondExitPercent: 40,
  /** Placeholder: chance that an item is well hidden, and the odds of finding it when it is. */
  wellHiddenPercent: 50,
  wellHiddenFindPercent: 70,
  /** Placeholder: odds of noticing each hidden site this close, each time something is inspected. */
  discoverPercent: 20,
  nearbyRange: 2,
} as const;

export const hospital = {
  /** Placeholder: chance that there is a back door. */
  backDoorPercent: 50,
  /** How likely each state is, relative to the others. */
  loot: [
    { type: 'full', weight: 1 },
    { type: 'partly-emptied', weight: 1 },
    { type: 'stripped', weight: 1 },
  ],
  /** Placeholder: medicine in each state, inclusive. */
  stock: {
    full: { bandages: { min: 5, max: 7 }, 'medicine-kit': { min: 2, max: 3 } },
    'partly-emptied': { bandages: { min: 1, max: 3 }, 'medicine-kit': { min: 0, max: 1 } },
    stripped: { bandages: { min: 0, max: 0 }, 'medicine-kit': { min: 0, max: 0 } },
  },
  /** Placeholder: of the things without medicine, how many somebody went through before the run. */
  searchedPercent: { full: 0, 'partly-emptied': 50, stripped: 100 },
  /** Placeholder: how likely medicine is in one thing of each room, relative to the others. None in rooms left out. */
  medicineWeights: {
    bandages: { pharmacy: 3, ward: 4, 'operating-theatre': 2, 'entrance-hall': 1, 'waiting-room': 1, 'x-ray-room': 1, mortuary: 1 },
    'medicine-kit': { pharmacy: 8, 'operating-theatre': 2, ward: 1 },
  },
  /** Placeholder: things to read in each run, how many of them are useful, both inclusive, and in how many rooms they are at least. */
  texts: { total: { min: 7, max: 9 }, useful: { min: 2, max: 3 }, fewestRooms: 6 },
  /** Placeholder: companions this much slower than whoever leads them, as extra time, still keep up. */
  keepPacePercent: 25,
  /**
   * Placeholder: takes the place of `contact.openPercent.room` for someone who slips away through a door.
   * With this, someone awake and rested by day, with average Survival, notices it half the time.
   */
  slipAwayOpenPercent: 143,
  /**
   * Placeholder: chance for each step's time that the player shares a room with someone they have yet
   * to meet, that the two of them look up.
   */
  lookPercent: 25,
  /** Placeholder: running away from room to room. */
  chase: {
    /** Chance to be caught in each room, and what it changes if one is slowed down more than the other. */
    caught: { percent: 24, slowedPercent: 50, least: 5, most: 85 },
    /** Chance to be lost in the first room. In the second it is twice that, and so on. */
    lostPercent: 7,
    /** Nobody runs after someone for longer than this. */
    mostRooms: 8,
    /** Whoever takes longer than this to cross a room is caught, in steps of their own pace. */
    stepsPerRoom: 20,
    /** Chance to hear someone who is after them in each room, for ordinary perception. */
    hearPercent: 55,
    /** Someone who lets go of it stays where they are for so long, rather than walk into the other after all. */
    pauseMinutes: 5,
    /** Nobody goes after anyone, or takes a way round, when their area closes within this time. */
    closingHours: 2,
    /** Whether to go after someone. Comes on top of `violence.attack`, and as there, zero or more means yes. */
    weigh: {
      reluctance: -8,
      /** Of the health they have lost below `violence.stop.hurtBelow`. */
      hurtPercent: -130,
      /** Of what fear does as in `social.feelingPercent`. */
      fearPercent: 100,
      /** If only the other is as slowed down as can be, or only they are. */
      slowed: 30,
      perRoom: -5,
    },
  },
} as const;

export const scan = {
  /** Placeholder: tiles. */
  range: 8,
  /** Placeholder: chance of finding each hidden site in range. */
  findPercent: 60,
  /** Whether a hidden site on the contestant's own tile is always found, by scanning or inspecting. */
  alwaysFindsOwnTile: true,
} as const;

export const map = {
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
} as const;

export const sites = {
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
  /** Placeholder: radars on the whole island, on top of what lots and caches hold. */
  radars: 4,
  /** Placeholder: bandages in all lots together, on top of what else they hold. */
  bandages: 5,
  /** To tune: how many caches and lots hold ammunition on top of what else they hold, and the rounds in each, inclusive. */
  ammunition: { cache: { min: 3, max: 5 }, lot: { min: 1, max: 2 }, rounds: { min: 3, max: 6 } },
  /** Placeholder: preferred least distance between two large places. From 31 on, no two are in the same quadrant. */
  largeSpacing: 32,
  /** To tune: of the land that suits a large place, the share nearest to the middle of the island, where it goes if there is room. */
  largeInnerPercent: 30,
  /** Placeholder: tiles from which a large place can be seen. */
  largeSeenFrom: 8,
} as const;

export const collar = {
  /** To tune. */
  minutesPerTry: 10,
  /** The last wrong one detonates it. */
  tries: 3,
} as const;

export const graves = {
  /** To tune: tiles from which a grave can be seen, by day or night. */
  seenFrom: 8,
} as const;
