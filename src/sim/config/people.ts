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
  traits: { min: 5, max: 95 },
  /** Bold enough, or else not calm enough, makes for a temperament. The rest are cautious. */
  temperament: { boldFrom: 62, restlessBelow: 50 },
  values: [
    { type: 'family', weight: 3 },
    { type: 'fairness', weight: 3 },
    { type: 'no-killing', weight: 3 },
    { type: 'own-life', weight: 3 },
  ],
  /** How common each goal is, and the trait that makes it more likely when high, or when low. */
  goals: [
    { type: 'survive', weight: 3, trait: 'generous', isHigh: false },
    { type: 'home', weight: 2, trait: 'loyal', isHigh: true },
    { type: 'refuse', weight: 2, trait: 'bold', isHigh: false },
    { type: 'company', weight: 2, trait: 'trusting', isHigh: true },
    { type: 'escape', weight: 2, trait: 'bold', isHigh: true },
    { type: 'truth', weight: 2, trait: 'honest', isHigh: true },
  ],
  /** Chance of a goal that is about the person they are tied to, by the kind of tie. */
  protectPercent: { family: 60, partner: 55, friend: 25, coworker: 5, ex: 5, rival: 0 },
  scorePercent: { family: 0, partner: 0, friend: 0, coworker: 0, ex: 25, rival: 45 },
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
  /** First impressions of a stranger vary this much either way. */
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
    calmPercent: 30,
    /** Of their affection for whoever died. */
    deathPercent: 45,
    company: 8,
    /** On the last day. */
    days: -18,
    hungry: -8,
  },
  /** What tips someone without hope one way or another, besides traits. */
  turnTo: { needed: -25, company: 25 },
  /** Goals that losing hope takes away, and what comes instead. */
  goalAfter: {
    'seek-company': { from: ['survive', 'refuse', 'truth'], to: 'company' },
    'take-risks': { from: ['refuse', 'survive'], to: 'escape' },
    'give-up': { from: ['escape', 'truth'], to: 'refuse' },
  },
  /** How bold to want to get even with a thief, and how loyal to want to repay a life. */
  avengeFromBold: 55,
  repayFromLoyal: 60,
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
  /** Hours by themselves that people notice, and how trusting and loyal those are who mind. */
  aloneHours: 48,
  sociableFrom: 45,
  hidingEveryHours: 24,
} as const;
