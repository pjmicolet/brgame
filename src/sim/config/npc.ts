/**
 * Placeholder: how NPCs decide about company. Everything that matters adds to or takes from a
 * score, and zero or more means yes. Percentages are of a trait's distance from 50, of a feeling
 * or of a memory's effect.
 */
export const social = {
  maxGroup: 3,
  /** Tiles within which companions keep an eye on each other. */
  sight: 20,
  /** The longest way back to the leader from where the others look for food. */
  forageSteps: 36,
  /** The leader waits for anyone further away than this. */
  waitBeyond: 18,
  /** Reasons kept for each decision. */
  reasons: 3,
  /** Reasons that weigh less than this share of the main one are not worth mentioning. */
  minorReasonPercent: 20,
  /** From this much affection on, people look for each other and wake each other up. */
  fondFrom: 25,
  /** What a goal adds for joining and staying, and how much of the pressure of time it lets in. */
  goals: {
    survive: { join: -15, stay: -22, share: -20, pressurePercent: 130, foodWanted: 2 },
    home: { join: -8, stay: -5, share: -5, pressurePercent: 120, foodWanted: 1 },
    refuse: { join: -12, stay: 6, share: 10, pressurePercent: 40, foodWanted: 0 },
    /** For anyone but their target. */
    protect: { join: -12, stay: -12, share: -10, pressurePercent: 80, foodWanted: 1 },
    company: { join: 22, stay: 22, share: 10, pressurePercent: 25, foodWanted: 0 },
    escape: { join: 12, stay: 10, share: 5, pressurePercent: 60, foodWanted: 0 },
    truth: { join: 4, stay: -4, share: 0, pressurePercent: 90, foodWanted: 0 },
    score: { join: -12, stay: -12, share: -5, pressurePercent: 100, foodWanted: 0 },
  },
  /** Instead of the above, towards the person that the goal is about. */
  target: { protect: 60, score: -80 },
  feelingPercent: { affection: 35, trust: 25, fear: -30 },
  /** Fairness makes being refused food, and unequal treatment, count this much more. */
  fairnessPercent: 200,
  /** Towards family and partners, for those who value family. */
  familyBonus: 20,
  /** Towards an ex or a rival, whatever they feel now. */
  badBlood: { join: -4, stay: -16 },
  join: {
    stranger: 2,
    /** Anyone they knew before, among so many strangers. */
    familiar: 22,
    empathyPercent: 30,
    aggressionPercent: -25,
    timidPercent: 25,
    /** Someone without food hopes for help. */
    noFood: 16,
  },
  /** What losing hope adds to joining someone, and to giving them food. */
  outlook: {
    steady: { join: 0, share: 0 },
    'seek-company': { join: 32, share: 15 },
    'give-up': { join: -8, share: 22 },
    'take-risks': { join: 8, share: 0 },
  },
  /** Taking food from a sleeping stranger. */
  rob: {
    stranger: -28,
    empathyPercent: -75,
    temptationPercent: 55,
    noFood: 16,
    hungry: 22,
    fairness: -25,
    ownLife: 10,
    survive: 10,
    refuse: -15,
  },
  stay: {
    usedToCompany: 6,
    empathyPercent: 25,
    determinismPercent: 20,
    temptationPercent: -25,
    timidPercent: 25,
    hungry: -22,
    slowedDown: { base: -28, empathyPercent: 55, temptationPercent: -15 },
    /** A death read out draws some closer and drives others apart. */
    death: { empathyPercent: 25, aggressionPercent: -20 },
    clash: { base: -16, aggressionPercent: -10, determinismPercent: 15 },
    /** For each item of food more that someone else has, up to a few, to those who would steal. */
    temptation: -20,
    temptingItems: 3,
  },
  /** Nothing up to this much pressure on everyone, and then evenly more, up to `most` on the last day. */
  pressure: { from: 1 / 6, most: -62, aggressionPercent: 50, determinismPercent: -80, ownLifePercent: 135, refusesToKillPercent: 60 },
  share: { stranger: -16, companion: 16, empathyPercent: 80, temptationPercent: -25, plenty: 20, last: -24, hungry: -18, fairness: 18, ownLife: -10 },
  /** Above this, unhappiness only leads to an argument. */
  argueFrom: -14,
  /** Below this much honesty they leave without a word. */
  openFromHonesty: 50,
  /** Who may take food along. */
  steal: { fromTemptation: 53, belowEmpathy: 60, belowAffection: 45 },
  /** From this much fear on they do not dare to say it either. */
  slipAwayFromFear: 35,
  /** Before asking again for food, or for company after being turned down. */
  askEveryHours: 6,
  /** How long the player has to give food to a companion who asks, before it counts as a no. */
  playerAnswerHours: 2,
  /** Hurt enough to slow the others down. */
  slowBelowHealthPercent: 60,
  /** Extra hours to wait outside the base for someone they want to protect. */
  protectLingerHours: 2,
} as const;

/** Placeholder: everything about how NPCs behave. */
export const npc = {
  /** The last one awake keeps watch for this long after the others fell asleep. */
  watchHours: 2,
  /** Items of food more that people want when others may come to depend on them. */
  foodForCompany: 1,
  /** For those who take risks because they have lost hope. */
  reckless: { leaveHours: 2, wanderPercent: 60, foodSteps: 40 },
  /** Chance of moving on for those who want to be found by others. */
  seekingWanderPercent: 75,
  temperaments: {
    cautious: {
      /** Hours before an area closes when they set out to leave it, at full speed. */
      leaveHours: 18,
      /** Chance each day of missing the announcement, unless it names the area they are in. */
      missesPercent: 1,
      /** Hours awake after which they go to sleep, if it is night. */
      sleepyAfterHours: 13,
      /** Hours to wait outside the base for a friend. */
      lingerHours: 0,
      /** Items of food to carry before turning to other things. */
      foodWanted: 4,
      /** Chance of moving on when nothing needs doing, rather than resting or scanning. */
      wanderPercent: 10,
      avoidsStrangers: true,
    },
    bold: {
      leaveHours: 2,
      missesPercent: 4,
      sleepyAfterHours: 16,
      lingerHours: 2,
      foodWanted: 2,
      wanderPercent: 35,
      avoidsStrangers: false,
    },
    restless: {
      leaveHours: 5,
      missesPercent: 2,
      sleepyAfterHours: 17,
      lingerHours: 1,
      foodWanted: 3,
      wanderPercent: 70,
      avoidsStrangers: false,
    },
  },
  /** People travelling together leave a closing area this many hours ahead. */
  groupLeaveHours: 18,
  /** With less time than this, each of them finds their own way out. */
  ownWayOutHours: 9,
  eatWhenHoursLeft: 4,
  sleep: { minHours: 5, maxHours: 9 },
  /** Hours awake after which they sleep even by day. */
  sleepAnywayAfterHours: 24,
  /** So much sooner they go to sleep at night when badly hurt, with something to eat and nobody around. */
  hurtSleepsEarlierHours: 4,
  /** Hours awake after which they sleep when the friend they follow does. */
  sleepAlongAfterHours: 5,
  /** Hours that someone woken by the player stays up with them, however tired. */
  staysUpAfterWakingHours: 3,
  restBelowHealthPercent: 60,
  /** Foraged spots that they avoid going back to, for each person in the group. */
  spotsRemembered: 8,
  /** How far they move on from ground that someone else has foraged. */
  pickedCleanRange: 8,
  /** How far away they will go for food, when leaving the base, for a stroll, for a lost friend and to avoid someone. */
  foodSteps: 24,
  scatterSteps: { min: 20, max: 80 },
  wanderSteps: { min: 20, max: 60 },
  lookForCompanionSteps: 60,
  /** How far from the player companions look for food, unless they are about to starve. */
  nearPlayerSteps: 6,
  /** Hours out of sight after which they stop waiting or looking for their companions. */
  waitForCompanionHours: 5,
  avoidSteps: 20,
  /** They keep away from people they feel this badly about, or fear this much. */
  unwelcomeBelow: -20,
  unwelcomeFromFear: 45,
  /** How close those who want answers like to be to the base. */
  nearBaseTiles: 28,
} as const;

/** Placeholder: visits to large places. Points as in `social`: zero or more means that they go. */
export const visits = {
  /** The furthest they will go for it. */
  steps: 90,
  perStep: -0.4,
  /** Hours they can go without eating, counting what they carry, before they set out, and before they leave. */
  fedHours: { toGo: 14, toStay: 6 },
  /** Hours they stay at most. */
  hours: { medicine: 8, ambush: 12, 'look-around': 4 },
  /** Hours before anyone goes there again. */
  againAfterHours: 12,
  /** How likely passages seem to lead somewhere, on the scale of `LargePlaceLoot.weights`. */
  passageAppeal: 4,
  medicine: {
    /** Nobody goes for less than this share of their health, and with what they have they want to get back to so much. */
    missingPercent: 25,
    enoughPercent: 85,
    /** Points for each percent of health they are missing. */
    perMissingPercent: 1,
    danger: -30,
    aggressionPercent: 40,
    determinismPercent: 10,
    company: 10,
    recklessBonus: 15,
  },
  ambush: {
    chance: 20,
    reluctance: -65,
    empathyPercent: -40,
    aggressionPercent: 60,
    determinismPercent: 20,
    temptationPercent: 10,
    armed: 15,
    survive: 20,
    ownLife: 15,
    recklessBonus: 20,
  },
  'look-around': {
    danger: -30,
    aggressionPercent: 40,
    determinismPercent: 10,
    truth: 25,
    nowhereElse: 25,
    /** For those who want to stay out of all this. */
    wary: -30,
    recklessBonus: 15,
  },
} as const;
