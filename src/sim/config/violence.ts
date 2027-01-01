/** Placeholder: everything about fighting. Two people take turns, one move each. */
export const fighting = {
  /** What a gun or crossbow is loaded with, and the most it holds. Nothing more can be found for the crossbow. */
  shots: { pistol: 6, automatic: 12, crossbow: 4 },
  loadMinutes: 3,
  /** Chance to hit in percent, and health lost, for someone of ordinary skill. For guns, of each bullet. */
  weapons: {
    pistol: { hit: 34, damage: 44 },
    automatic: { hit: 22, damage: 36 },
    crossbow: { hit: 64, damage: 37 },
    axe: { hit: 60, damage: 33 },
    sickle: { hit: 66, damage: 27 },
    knife: { hit: 70, damage: 25 },
    bat: { hit: 70, damage: 23 },
    'frying-pan': { hit: 68, damage: 18 },
    fork: { hit: 70, damage: 16 },
    'pot-lid': { hit: 66, damage: 13 },
  },
  /** Chance that a bullet that hits does critical damage, and how many are fired in a turn. */
  guns: {
    pistol: { criticalPercent: 65, burst: 1 },
    automatic: { criticalPercent: 50, burst: 3 },
  },
  bareHands: { hit: 68, damage: 11 },
  /** A gun or crossbow with nothing left to fire. */
  empty: { hit: 62, damage: 12 },
  /** Damage varies this much either way. */
  spreadPercent: 30,
  /** What each point of Fighting above 5 adds, and each below takes away. */
  hitPerSkill: 3,
  damagePercentPerSkill: 5,
  /** What someone loses at the most hurt and tired. Both together at most double it. */
  slowedHit: 20,
  slowedDamagePercent: 25,
  /** For the blow that nobody saw coming. */
  surpriseHit: 20,
  hitOdds: { least: 10, most: 95 },
  /** No blow costs more than this share of full health, so nobody healthy dies of one. */
  mostDamagePercent: 55,
  /** The same for everything that a gun fires in one turn, critical or not. */
  gunMostDamagePercent: 85,
  /** A critical hit does this much of the usual damage. The limit is for all but guns. */
  critical: { damagePercent: 175, mostDamagePercent: 59 },
  /** The first blow against a sleeping companion, or each bullet of it. Nothing limits it. */
  asleep: { hit: 100, damagePercent: 450 },
  /** From how much of full health lost a blow looks solid or heavy. */
  solidFromPercent: 12,
  heavyFromPercent: 25,
  /** Chance of getting away, and what changes it: being slowed down oneself, or the other, and each failed try in this fight. */
  flee: { percent: 30, slowedPercent: 40, least: 10, perFailedTry: 15, most: 95 },
  /** Neither can go on after this many turns. */
  mostTurns: 30,
  /** In steps. */
  shotsHeard: { range: 40, near: 16 },
  /** Companions this near, in steps, can take part in a fight. */
  joinRange: 3,
  /** Chance that someone who protects a companion takes a blow meant for them. */
  shieldPercent: 75,
} as const;

/**
 * Placeholder: how NPCs decide about violence. As in `social`, points add up and zero or more
 * means yes.
 */
export const violence = {
  /** On top of what they feel for each other: see `social.feelingPercent`. Fear does not count. */
  feelingPercent: 60,
  attack: {
    reluctance: -44,
    empathyPercent: -70,
    aggressionPercent: 50,
    determinismPercent: 10,
    temptationPercent: 25,
    values: { family: -5, fairness: -18, 'own-life': 18 },
    /** They never attack, but judge the attacks of companions by these numbers too. */
    refusesToKill: 0,
    goals: { survive: 24, home: 4, refuse: -60, protect: 0, company: -30, escape: -6, truth: -10, score: 0 },
    /** The person they want to get even with, or to protect. */
    target: { score: 90, protect: -200 },
    ties: { family: -80, partner: -80, friend: -60, coworker: -25, ex: 5, rival: 12 },
    noFood: 10,
    hungry: 18,
    /** For each time that they seem twice as strong, or half. */
    perDoubling: 18,
    mostFromStrength: 32,
    asleep: 18,
    /** For each companion with them, and for each of their own who is near enough to help. */
    companion: -12,
    ownCompanion: 12,
    /** In front of everyone at the base. */
    crowd: -40,
    outlook: { steady: 0, 'seek-company': -20, 'give-up': -30, 'take-risks': 14 },
  },
  /** When to stop fighting. */
  stop: {
    eagerness: -45,
    /** What the days running out add, in even steps from no pressure to all of it, for someone ordinary: few let go of a chance to be one of the last. */
    byPressure: [0, 0, -3.2, -11.2, -28, -52, -76],
    /** Hurt below this share of full health. Each percent less adds this much, in percent. */
    hurtBelow: 60,
    hurtPercent: 150,
    perDoubling: 12,
    mostFromStrength: 24,
    aggressionPercent: -40,
    determinismPercent: -10,
    values: { family: 0, fairness: 0, 'own-life': 10 },
    refusesToKill: 18,
    goals: { survive: 0, home: 8, refuse: 25, protect: 0, company: 8, escape: 6, truth: 4, score: -10 },
    target: { score: -50, protect: 200 },
    wasAttacked: 12,
    outlook: { steady: 0, 'seek-company': 10, 'give-up': 0, 'take-risks': -18 },
  },
  /** They spare someone hurt below this share of full health, if kind enough or loath to kill. */
  spare: { belowPercent: 40, fromEmpathy: 65 },
  /** What they expect from asking to stop, in percent, to weigh against running. */
  plea: { percent: 10, perConversation: 6, food: 15, giveFoodBelowPercent: 50 },
  /** Whether to stop when asked to. */
  truce: {
    reluctance: -40,
    perConversation: 6,
    food: 22,
    foodWhenHungry: 22,
    empathyPercent: 35,
    aggressionPercent: -20,
    determinismPercent: -5,
    temptationPercent: -10,
    values: { family: 0, fairness: 12, 'own-life': 0 },
    refusesToKill: 60,
    target: { score: -90, protect: 200 },
    wasAttacked: 16,
  },
  /**
   * What companions do in a fight of several people. Anything from zero on is a yes. Feelings
   * towards companions count as in `social.feelingPercent`, on top of all this.
   */
  company: {
    /** Whether to strike at someone on the other side. */
    strike: {
      reluctance: -14,
      aggressionPercent: 80,
      determinismPercent: 50,
      defending: { empathyPercent: 30, temptationPercent: -35 },
      attacking: { temptationPercent: -25 },
      values: { family: 0, fairness: 0, 'own-life': -12 },
      refusesToKill: -30,
      goals: { survive: -8, home: -4, refuse: -25, protect: 0, company: 8, escape: 0, truth: 0, score: 0 },
      /** Someone they want to get even with is on the other side, or someone they want to protect on theirs. */
      target: { score: 80, protect: 80 },
      companionAttacked: 16,
      notTheirQuarrel: -60,
      perDoubling: 8,
      mostFromStrength: 16,
      /** For each person more on their own side. */
      perPerson: 8,
      /** Of the health that they, or the companion worst off, have lost below `stop.hurtBelow`. */
      hurtPercent: -80,
      inDangerPercent: 40,
      /** For each companion who is out of the fight. */
      companionDown: { base: 8, aggressionPercent: 50, determinismPercent: 15 },
      /** For staying with whoever they are up against already. */
      sticking: 10,
      outlook: { steady: 0, 'seek-company': 0, 'give-up': -15, 'take-risks': 14 },
    },
    /** Whether to run. */
    run: {
      reluctance: -30,
      empathyPercent: -30,
      aggressionPercent: -85,
      determinismPercent: -75,
      temptationPercent: 35,
      values: { family: 0, fairness: 0, 'own-life': 14 },
      refusesToKill: 0,
      goals: { survive: 8, home: 6, refuse: 8, protect: 0, company: -8, escape: 4, truth: 0, score: -6 },
      /** Someone they want to protect is on their side. */
      protects: -200,
      notTheirQuarrel: 10,
      perDoubling: 10,
      mostFromStrength: 20,
      perPerson: -10,
      hurtPercent: 140,
      companionDown: 12,
      outlook: { steady: 0, 'seek-company': 0, 'give-up': 0, 'take-risks': -18 },
    },
    /** Whether to step in front of a companion. */
    protect: {
      reluctance: -34,
      empathyPercent: 25,
      aggressionPercent: 30,
      determinismPercent: 30,
      temptationPercent: -30,
      values: { family: 4, fairness: 4, 'own-life': -20 },
      refusesToKill: 18,
      target: 70,
      inDangerPercent: 90,
      hurtPercent: -120,
      notTheirQuarrel: -30,
    },
    /** Whether to ask the others to stop. */
    plead: {
      reluctance: -26,
      empathyPercent: 40,
      aggressionPercent: -20,
      determinismPercent: -5,
      temptationPercent: -10,
      perConversation: 4,
      values: { family: 0, fairness: 8, 'own-life': 0 },
      refusesToKill: 50,
      caresAbout: 45,
      notTheirQuarrel: 20,
    },
    /** Whether a companion had reason enough to attack someone, on top of what `attack` makes of it. */
    approve: { tolerance: 20, noKilling: -40, wronged: 45 },
    /** Whether to stop because a companion has asked for it, on top of `stop`. */
    follow: 25,
    /** What numbers and losses add to `stop`, for those the fight began with. */
    stop: { perPerson: -8, companionDown: 10 },
    /** Whether to mind that nothing was left of what the others carried. */
    cheated: { readiness: 6, empathyPercent: -60, temptationPercent: 20, noFood: 16, fairness: 14 },
  },
} as const;
