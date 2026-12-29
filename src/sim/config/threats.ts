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
    boldPercent: 50,
    calmPercent: 20,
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
  bluff: { base: 6, boldPercent: 60, calmPercent: 60, most: 70 },
  /** Towards attacking the player for it, and as much again as they were threatened before. */
  provoked: 12,
  /** Towards attacking someone whose gun has just clicked. */
  sawEmpty: 25,
  running: { reluctance: 18, threatPercent: 50, boldPercent: 50, calmPercent: 40, fearPercent: 30 },
  /** Of their food, rounded up. */
  foodSharePercent: 50,
  /** Whether a companion of the player minds. */
  minding: { tolerance: 15, fairness: 25, generousPercent: 40, honestPercent: 40, caresAbout: 60 },
} as const;
