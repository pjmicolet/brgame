export const cast = {
  /** The player included. */
  size: 50,
  minAge: 18,
  maxAge: 70,
  /** Share of the NPCs with a tie to another NPC. */
  tiedPercent: 33,
  /** Placeholder: chance that a tie is between three people rather than two. */
  triosPercent: 20,
  /** Placeholder: how common each kind of tie is. */
  tieKinds: [
    { type: 'family', weight: 3 },
    { type: 'partner', weight: 3 },
    { type: 'ex', weight: 2 },
    { type: 'friend', weight: 4 },
    { type: 'coworker', weight: 3 },
    { type: 'rival', weight: 2 },
  ],
  trioKinds: [
    { type: 'family', weight: 1 },
    { type: 'friend', weight: 1 },
    { type: 'coworker', weight: 1 },
  ],
  /** Placeholder: most years between siblings, and between a parent and child. */
  siblingAgeGap: 10,
  parentAgeGap: { min: 20, max: 38 },
  /** Placeholder: chance that a family tie is a parent with children rather than siblings. */
  parentPercent: 50,
  /** Placeholder: most years between partners or exes. */
  partnerAgeGap: 12,
  sameSexPercent: 10,
  partnerSameNamePercent: 50,
  /** Placeholder: full health at the youngest and oldest age, and how far people differ. */
  health: { young: 110, old: 70, spread: 8 },
  /** Placeholder: each stat at the youngest and oldest age, from 1 to 10. */
  skill: { young: 4, old: 8, spread: 2 },
} as const;

/** Placeholder: everything about who NPCs are. */
export const character = {
  /** Checked in this order. The rest are cautious. */
  temperament: { boldFromAggression: 58, restlessBelowDeterminism: 45 },
  values: [
    { type: 'family', weight: 3 },
    { type: 'fairness', weight: 3 },
    { type: 'own-life', weight: 3 },
  ],
  /** Chance of a goal that is about the person they are tied to, by the kind of tie. */
  findPercent: { family: 60, partner: 55, friend: 25, coworker: 5, ex: 5, rival: 0 },
  killPercent: { family: 0, partner: 0, friend: 0, coworker: 0, ex: 25, rival: 45 },
  /** How people feel about someone they are tied to, before their own share of `spread`. */
  tieFeelings: {
    family: { affection: 65, trust: 55, fear: 0 },
    partner: { affection: 70, trust: 55, fear: 0 },
    friend: { affection: 50, trust: 45, fear: 0 },
    coworker: { affection: 15, trust: 20, fear: 0 },
    ex: { affection: 15, trust: 5, fear: 5 },
    rival: { affection: -35, trust: -30, fear: 15 },
  },
  tieSpread: 30,
  /** The same for exes and rivals, whose old feelings run deeper. */
  looseSpread: 60,
  /** Who can be waiting at home. */
  home: { oldestChild: 14, childAgeGap: 20, grandchildFrom: 56 },
  /** First impressions of a stranger. Only those with points above zero for fear feel any. */
  strangerTrust: { empathyPercent: 35, aggressionPercent: -25 },
  strangerFear: { aggressionPercent: -50, determinismPercent: -15 },
  /** They vary this much either way. */
  strangerSpread: 20,
  /** Most strangers whose first impression they keep. */
  strangersRemembered: 12,
} as const;

/** Placeholder: what people go through by themselves, and what it does to them. */
export const lives = {
  /** Hope runs from about -100 to 100. Between the two thresholds nothing changes. */
  hope: {
    lostBelow: -42,
    foundFrom: -26,
    aggressionPercent: -15,
    determinismPercent: 25,
    /** Of their affection for whoever died. */
    deathPercent: 45,
    company: 8,
    /** On the last day. */
    days: -18,
    hungry: -8,
  },
  /** What tips someone without hope one way or another. */
  turnTo: {
    traits: {
      'take-risks': { aggressionPercent: 100, determinismPercent: 30 },
      'give-up': { aggressionPercent: -25, determinismPercent: -55 },
      'seek-company': { empathyPercent: 60, aggressionPercent: -25, determinismPercent: 20, temptationPercent: -30 },
    },
  },
  /** Goals that losing hope takes away, and what comes instead. Whoever has someone waiting at home keeps theirs. */
  goalAfter: {
    'seek-company': { from: ['survive', 'stop-killing', 'leave'], to: 'company' },
    'take-risks': { from: ['stop-killing', 'survive'], to: 'leave' },
    'give-up': { from: ['leave'], to: 'stop-killing' },
  },
  /** To want to get even with a thief, and to want to repay a life. */
  avengeFromAggression: 52,
  repayFromEmpathy: 60,
  /** Items of food that feel like plenty. */
  stockedUp: 4,
  /** Hours of losing health to hunger before it is more than a missed meal. */
  starvingAfterHours: 5,
  /** Out of a closing area with less time left than this. */
  closeCallHours: 3,
  placesRemembered: 30,
  /** Hours after leaving the base before where they are counts as their own choice. */
  pursueAfterHours: 12,
  /** Areas gone through without finding someone before it is worth telling. */
  areasPerSearch: 4,
  /** Hours by themselves that people notice, and from how much empathy on they mind. */
  aloneHours: 48,
  lonelyFromEmpathy: 42,
  hidingEveryHours: 24,
} as const;
