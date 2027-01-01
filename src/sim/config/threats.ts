/** Placeholder: demanding food or a weapon by threat. Points as in judge.ts. */
export const threats = {
  /** Off, everyone can tell whether someone else's gun is loaded. */
  hidesEmptyGuns: true,
  /** How dangerous each of these makes someone look. */
  looks: {
    automatic: 62,
    pistol: 56,
    crossbow: 38,
    axe: 34,
    sickle: 30,
    knife: 26,
    bat: 22,
    'frying-pan': 12,
    fork: 10,
    'pot-lid': 4,
  },
  /** A gun that is known to be empty. */
  emptyGun: 6,
  /** For each companion who is awake and there. */
  perCompanion: 20,
  /** How much less dangerous someone looks who is hurt. */
  hurt: { unhurt: 0, hurt: 8, 'badly-hurt': 20, 'barely-standing': 35 },
  /** What is left of a threat right after backing down. */
  backedDownPercent: 25,
  /** From how much threat the player can see that it works on someone. */
  hints: { uneasyFrom: 15, frightenedFrom: 40 },
  givingIn: {
    reluctance: { food: 30, weapon: 38 },
    aggressionPercent: -40,
    determinismPercent: -30,
    fearPercent: 30,
    knownToKill: 15,
    starving: 28,
    hungry: 10,
    /** For having been threatened before, fading with the memory. */
    askedAgain: 25,
    /** They have just seen the gun fire. */
    provedLoaded: 45,
  },
  /** The chance in percent that someone says a gun isn't loaded. */
  bluff: { base: 6, aggressionPercent: 30, determinismPercent: 65, most: 70 },
  /** Towards attacking the player at first sight, for someone who wants something badly enough to threaten for it. */
  wouldRatherDemand: -100,
  /** Towards attacking the player for it, and as much again as they were threatened before. */
  provoked: 12,
  /** Towards attacking someone whose gun has just clicked. */
  sawEmpty: 25,
  running: { reluctance: 18, threatPercent: 50, aggressionPercent: -30, determinismPercent: -45, fearPercent: 30 },
  /** Of their food, rounded up. */
  foodSharePercent: 50,
  /** Whether someone threatens another. */
  demanding: {
    reluctance: 42,
    noFood: 18,
    hungry: 22,
    starving: 35,
    badlyArmed: 15,
    /** Of what the days running out weigh, see `social.pressure`. */
    pressurePercent: 80,
    empathyPercent: -75,
    aggressionPercent: 20,
    determinismPercent: 5,
    temptationPercent: 45,
    values: { family: 0, fairness: -14, 'own-life': 12 },
    refusesToKill: -20,
    /** How they have to look at least, and how much less dangerous than the other at most. */
    leastLook: 10,
    mostOutmatched: 20,
    /** Up to this look, someone wants a better weapon. */
    badlyArmedUpTo: 20,
    againAfterHours: 24,
  },
  /** How scared someone is of the person they threaten. */
  dread: { aggressionPercent: -30, determinismPercent: -65, fearPercent: 50, threatPercent: 50, uneasyFrom: 6, scaredFrom: 28 },
  /** Towards attacking the player, for what they did about a threat. */
  defied: { 'was-refused': 30, 'was-doubted': 20, 'kept-waiting': 45, 'ran-from-them': 0, 'not-believed': 0 },
  /** Towards attacking the player, who says that they have nothing. */
  disbelief: { empathyPercent: -40, aggressionPercent: 30 },
  /** Whether someone fires a round to prove that their gun is loaded. */
  proving: { reluctance: 5, wasDoubted: 20, aggressionPercent: 50, determinismPercent: 15 },
  /** The chance in percent that someone has had enough of being analysed: the first time, more for each time before, and at most. */
  stallingPercent: { first: 5, each: 25, most: 90 },
  /** Whether someone hurts the player who has given in. The score adds to the least chance in percent. */
  hurting: {
    reluctance: 45,
    mightFollow: 10,
    empathyPercent: -70,
    aggressionPercent: 30,
    determinismPercent: 10,
    temptationPercent: 30,
    values: { family: 0, fairness: -20, 'own-life': 12 },
    leastPercent: 40,
    mostPercent: 80,
  },
  /** Whether a companion of the player minds. */
  minding: { tolerance: 15, fairness: 25, empathyPercent: 65, temptationPercent: -40, caresAbout: 60 },
} as const;
