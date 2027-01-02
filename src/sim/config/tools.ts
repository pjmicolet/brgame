import type { SceneStage } from '../types.ts';

/** Placeholder: the debug scenarios in scenarios.ts. */
export const scenarios = {
  /** What companions feel for each other after some time together. */
  companionship: { affection: 40, trust: 45, fear: 0 },
  /** Hours after the start of the run. */
  dayHours: 8,
  nightHours: 16,
  asleepHours: 20,
  /** How long before the dawn of day 2, and how long the player has been up by then. */
  beforeDawnMinutes: 10,
  beforeDawnAwakeHours: 2,
  /** How long before the end of the last day, and how many others, at most, still wear a collar that works then. */
  lastDay: { minutes: 5, others: 13 },
  /** Health of someone who carries medicine or came for it, in percent. */
  woundedPercent: 40,
  /** How far the graves are from the player, in steps, and how long ago each person in them died. */
  graves: {
    near: { steps: 3, minutesAgo: 20 },
    shared: { steps: 5, minutesAgo: [40, 30] },
    outOfSight: { steps: 10, minutesAgo: 10 },
  },
  /** How long the player has slept when they are attacked. */
  sleptHours: 3,
  /** How long someone who has not noticed the player has been busy, but never more than half of what it takes. */
  busyMinutes: 20,
  /** How far off the person is whom someone looks for, in steps, and how long ago the player promised to help. */
  soughtFar: { min: 12, max: 25 },
  soughtNear: { min: 5, max: 9 },
  promisedHoursAgo: 3,
  /** How long ago someone turned the player down. */
  refusedHoursAgo: 1,
  /** How long ago the player hurt someone who is after them now, how badly in percent, and how many hours the others are out by then. */
  grudge: { hoursAgo: 10, harmPercent: 45, hours: 13 },
  /** How long ago the player had a first talk with someone who is after them. */
  firstTalkHoursAgo: 4,
  /** How long ago someone was last seen whom a hunter asks about. */
  sightingHoursAgo: 2,
  /** How far off that person is, in steps. If they are far, it is also further than `revenge.nearQuadrants`. */
  huntedFar: { min: 33, max: 80 },
  huntedNear: { min: 10, max: 24 },
  /** A companion who means to kill the player: what they feel, and how long ago they planned it and gave a hint. */
  plotter: { feels: { affection: -60, trust: -60, fear: 0 }, eveningHours: 11, plansAgo: 3, struckPlansAgo: 9, struckHintAgo: 2 },
  /** Short of joining a stranger by this much at most, someone will after a good conversation. */
  nearlyJoins: -12,
  /** Tries to get two people to notice each other in the way that was asked for. */
  attempts: 2000,
} as const;

export const smallScene = {
  /** Tiles along each side of the field that a scene is set in if it has no land of its own. */
  fieldTiles: 40,
  /**
   * To tune: the day of each stage, and how many are alive in all, those in the scene included.
   * A scene that names only its day is in the last stage whose `fromDay` has come.
   */
  stages: {
    start: { day: 1, fromDay: 1, alive: 44 },
    middle: { day: 4, fromDay: 3, alive: 21 },
    end: { day: 7, fromDay: 6, alive: 8 },
  } satisfies Record<SceneStage, { day: number; fromDay: number; alive: number }>,
} as const;

export const replay = {
  /** Placeholder: a replay file that asks for more contestants than this is refused. */
  maxContestants: 200,
} as const;
