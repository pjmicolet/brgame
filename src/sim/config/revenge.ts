/**
 * Placeholder: revenge, on whoever hurt someone badly or killed one of their own. As in `social`,
 * points add up and zero or more means yes.
 */
export const revenge = {
  /** Off, a wrong at most changes someone's goal, and nobody goes looking for anyone. */
  isOn: true,
  /** Hurt badly is losing at least this share of full health in one fight, in percent. */
  harmPercent: 25,
  /** Anyone with less aggression than this grows afraid instead. */
  timidBelow: 35,
  /** Whether to take it up, on top of what they feel for the other: see `violence.feelingPercent`. */
  takeUp: {
    hurt: { base: -26, aggressionPercent: 100, determinismPercent: 30 },
    killed: { base: -24, empathyPercent: 20, aggressionPercent: 100, determinismPercent: 45, temptationPercent: -25 },
    /** For who started the fight, them or the other. */
    wasAttacked: 14,
    startedIt: -14,
    /** Of the harm beyond `harmPercent`. */
    morePercent: 60,
    /** Of what they felt for the dead, and for partners and family. */
    fondPercent: 40,
    kin: 20,
    values: { family: 0, fairness: 8, 'own-life': -6 },
    refusesToKill: -8,
    goals: { survive: 0, home: 0, refuse: -15, protect: 0, company: -5, escape: -8, truth: -4, score: 0 },
    outlook: { steady: 0, 'seek-company': -8, 'give-up': -60, 'take-risks': 12 },
  },
  /** They set out from this share of full health. */
  fitPercent: 70,
  recoverHours: 72,
  /** Once they have set out, they give up when starving and below this share of full health. */
  wastingPercent: 40,
  /** What counts as a real weapon does at least this much damage in ordinary hands. */
  realWeaponDamage: 20,
  armHours: 10,
  armSteps: 40,
  /** Items of food that will do while they are after someone. */
  provisions: 1,
  /** Beyond this many quadrants they know which way to go. Up to it, they do not. */
  nearQuadrants: 2,
  /** How far they go in one direction before they look again, and how far round something in the way at least. */
  strideSteps: 24,
  aroundTiles: 10,
  /** The furthest they walk to where someone was seen, and to the next spot of their search. */
  leadSteps: 120,
  searchSteps: 48,
  /** Spots to look at in one area before moving on to the next, and how far they are apart. */
  spotsPerArea: 1,
  spotRange: 8,
  /** How many of the last areas and spots they do not go back to. */
  areasRemembered: 8,
  spotsRemembered: 16,
  /** Within so many steps they may see the person from a distance, and how likely that is compared with close by. */
  sightSteps: 12,
  sightPercent: 80,
  /** Before asking the same person again. */
  askAgainHours: 12,
  /** How long they go on without a lead, and in all. */
  noLeadHours: 48,
  huntHours: 96,
  /** Hurt by this much or more is being left for dead, in percent. */
  graveHarmPercent: 55,
  /** From this much honesty on, they admit that they gave the player away. */
  admitFromHonesty: 45,
  /**
   * Whether someone who was asked about the player calls out to warn them, on top of what they feel
   * for the player. Those who dislike or fear the player this much never do, which
   * takes more than a poor first impression.
   */
  warn: {
    ready: 12,
    empathyPercent: 90,
    aggressionPercent: -10,
    temptationPercent: -45,
    values: { family: 0, fairness: 15, 'own-life': -10 },
    refusesToKill: 15,
    dislikedBelow: -25,
    fearedFrom: 40,
    /** Those who like the player this much go to where they last saw them, for so many hours after they were asked. */
    seekFrom: 5,
    seekHours: 12,
    seekSteps: 60,
  },
  /** For how long people pass on that someone was asking about the player. */
  rumourHours: 24,
  /** Whether to hear the player out before attacking. As in `social`, points add up and zero or more means yes. */
  hearOut: {
    ready: -8,
    empathyPercent: 45,
    aggressionPercent: -70,
    determinismPercent: 30,
    temptationPercent: -30,
    values: { family: 0, fairness: 16, 'own-life': -16 },
    refusesToKill: 200,
    startedIt: 16,
    kinds: { 'stole-food': 6, hurt: 0, 'killed-companion': -6, 'killed-kin': -16 },
  },
  /** Whether the player can talk them out of it, on top of what they feel by then: see `social.feelingPercent`. */
  peace: {
    kinds: { 'stole-food': 6, hurt: -25, 'killed-companion': -10, 'killed-kin': -50 },
    /** Of what the player said to them. */
    saidPercent: 60,
    perConversation: 4,
    empathyPercent: 40,
    aggressionPercent: -45,
    determinismPercent: 15,
    temptationPercent: -10,
    values: { family: 0, fairness: 10, 'own-life': -8 },
    refusesToKill: 18,
    startedIt: 22,
    /** Tired of it: for each hour since they set out. */
    perHour: 0.4,
    mostForHours: 20,
    /** Of the health they have lost below `violence.stop.hurtBelow`. */
    hurtPercent: 50,
    /** From this score on, they look as if they might. */
    tornFrom: -20,
  },
  /** Whether a second talk without peace ends in a fight. If not, they give up. Those who refuse to kill always do. */
  fight: {
    ready: -6,
    kinds: { 'stole-food': -10, hurt: 0, 'killed-companion': 8, 'killed-kin': 20 },
    /** Of what the player said to them. */
    saidPercent: -60,
    empathyPercent: -60,
    aggressionPercent: 95,
    determinismPercent: -15,
    temptationPercent: 10,
    /** Of what being tired of it and hurt does for peace. */
    wearyPercent: -100,
  },
} as const;
