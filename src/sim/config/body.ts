export const actions = {
  walkTilesPerHour: 8,
  restHours: 1,
  /** Placeholder. */
  eatHours: 1 / 6,
  /** Placeholder. */
  wakeMinutes: 1,
  /** Placeholder: longest sleep that can be chosen in one action. */
  maxSleepHours: 10,
} as const;

export const injury = {
  /** Placeholder: at or below this percentage of full health, actions take double time. */
  slowestHealthPercent: 10,
} as const;

export const forage = {
  /** Placeholder: chance that there is food somewhere on a tile. */
  presentPercent: { forest: 50, field: 29 },
  /** Placeholder: odds of finding it when searching the right thing. */
  findPercent: 70,
  /** Placeholder: tiles around a find that are used up along with it. */
  spotRange: 3,
  /** Placeholder: hours before used-up ground has food again. */
  recoveryHours: 48,
} as const;

export const rest = {
  /** Placeholder: health regained per rest, unless starving. */
  healing: 5,
} as const;

/** To tune: health regained, and how long it takes someone at full speed. */
export const medicine = {
  bandages: { healing: 15, minutes: 10 },
  'medicine-kit': { healing: 40, minutes: 30 },
} as const;

export const sleep = {
  /** Placeholder: hours of being awake that one hour of sleep makes up for. */
  recoveryPerHour: 2,
  /**
   * Placeholder: health regained by sleeping for `healingHours`, unless starving. For each hour that
   * must not be less than what a rest gives.
   */
  healing: 40,
  healingHours: 8,
  /** Placeholder: hours awake after which tiredness starts to show. */
  tiredAfterHours: 16,
  /** Placeholder: hours awake after which a contestant collapses asleep. */
  exhaustedAfterHours: 36,
  /** Placeholder: extra time that actions take just before collapsing. */
  tiredSlowdownPercent: 50,
  /** Placeholder: shares of the way to collapsing at which the player is warned, the most urgent first. */
  warnings: [
    { level: 'barely-standing', from: 0.9 },
    { level: 'eyes-closing', from: 0.7 },
  ],
  /**
   * Placeholder: length of a collapse, in hours at full health. Must not exceed
   * `zones.escapeSleepHours`, or someone who collapses could be unable to leave a closing zone.
   */
  collapseHours: 8,
  /** Placeholder: least time that someone woken by an announcement stays up before collapsing. */
  wokenGraceHours: 4,
} as const;

export const hunger = {
  /** Placeholder: hours that a contestant who is completely full lasts. Everyone starts full. */
  fullHours: 24,
  /** To tune: hours that one item of food adds, up to being full. */
  hoursPerFood: 14,
  /** Placeholder: after that, hours it takes to lose each point of health. */
  hoursPerHealthLost: 1,
} as const;

export const perception = {
  /** Placeholder: percent at zero Survival. */
  basePercent: 50,
  /** Placeholder: percent added by each point of Survival. */
  percentPerSurvival: 10,
  /** Placeholder: share lost just before collapsing. */
  tiredLossPercent: 50,
  /** Placeholder: share lost at night. */
  nightLossPercent: 40,
} as const;

export const contestant = {
  /** Placeholder: the player, until character creation is designed. */
  name: { given: 'Alex', family: 'Reed' },
  age: 30,
  sex: 'female',
  maxHealth: 100,
  /** Placeholder: the player's value for every stat. */
  stat: 5,
} as const;
