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

/**
 * Placeholder: what each kind of memory does to feelings towards whoever it is about and to hope,
 * and how long until half is left.
 */
export const memories = {
  most: 20,
  /** Something that keeps happening counts up to this many times. */
  mostTimes: 4,
  kinds: {
    'stood-by': { affection: 5, trust: 6, fear: -2, hope: 2, halfLifeHours: 96 },
    'shared-food': { affection: 12, trust: 10, fear: 0, hope: 12, halfLifeHours: 72 },
    attacked: { affection: -50, trust: -70, fear: 30, hope: -14, halfLifeHours: 120 },
    'attacked-companion': { affection: -30, trust: -40, fear: 20, hope: -6, halfLifeHours: 96 },
    'killed-companion': { affection: -80, trust: -90, fear: 40, hope: -16, halfLifeHours: 300 },
    suspected: { affection: -14, trust: -22, fear: 14, hope: -4, halfLifeHours: 200 },
    'killed-dear': { affection: -80, trust: -90, fear: 25, hope: -10, halfLifeHours: 300 },
    helped: { affection: 28, trust: 32, fear: -8, hope: 14, halfLifeHours: 200 },
    'let-down': { affection: -16, trust: -26, fear: 0, hope: -8, halfLifeHours: 120 },
    'gave-away': { affection: -20, trust: -32, fear: 6, hope: -4, halfLifeHours: 120 },
    'stood-up-for': { affection: 14, trust: 18, fear: 0, hope: 8, halfLifeHours: 150 },
    'fought-beside': { affection: 6, trust: 6, fear: 0, hope: 4, halfLifeHours: 120 },
    'left-alone': { affection: -16, trust: -28, fear: 0, hope: -8, halfLifeHours: 150 },
    'left-them': { affection: -4, trust: -5, fear: 0, hope: -6, halfLifeHours: 72 },
    'needless-attack': { affection: -8, trust: -18, fear: 10, hope: -6, halfLifeHours: 150 },
    'attacked-dear': { affection: -35, trust: -50, fear: 15, hope: -10, halfLifeHours: 200 },
    'left-with-nothing': { affection: -8, trust: -10, fear: 0, hope: -3, halfLifeHours: 72 },
    'made-peace': { affection: 15, trust: 15, fear: -10, hope: 6, halfLifeHours: 96 },
    'gave-last-food': { affection: 30, trust: 25, fear: -5, hope: 24, halfLifeHours: 200 },
    'refused-food': { affection: -15, trust: -15, fear: 0, hope: -8, halfLifeHours: 48 },
    argued: { affection: -10, trust: -6, fear: 3, hope: -4, halfLifeHours: 24 },
    'turned-away': { affection: -8, trust: -8, fear: 0, hope: -4, halfLifeHours: 48 },
    parted: { affection: -8, trust: -8, fear: 0, hope: -8, halfLifeHours: 72 },
    'slipped-away': { affection: -25, trust: -45, fear: 0, hope: -16, halfLifeHours: 120 },
    threatened: { affection: -14, trust: -26, fear: 14, hope: -3, halfLifeHours: 48 },
    'robbed-by': { affection: -30, trust: -45, fear: 12, hope: -14, halfLifeHours: 150 },
    'backed-down': { affection: 0, trust: 0, fear: -15, hope: 0, halfLifeHours: 72 },
    'saw-empty': { affection: 0, trust: 0, fear: -10, hope: 0, halfLifeHours: 200 },
    'threatened-someone': { affection: -7, trust: -10, fear: 4, hope: -2, halfLifeHours: 72 },
    'stole-food': { affection: -50, trust: -80, fear: 15, hope: -22, halfLifeHours: 200 },
    /** Takes hope by how much they cared. See `lives.hope.deathPercent`. */
    death: { affection: 0, trust: 0, fear: 0, hope: 0, halfLifeHours: 96 },
    starving: { affection: 0, trust: 0, fear: 0, hope: -14, halfLifeHours: 36 },
    'saved-by-food': { affection: 0, trust: 0, fear: 0, hope: 30, halfLifeHours: 48 },
    'close-call': { affection: 0, trust: 0, fear: 0, hope: -8, halfLifeHours: 36 },
    'already-searched': { affection: 0, trust: 0, fear: 0, hope: -5, halfLifeHours: 24 },
    robbed: { affection: 0, trust: 0, fear: 0, hope: -22, halfLifeHours: 72 },
    lonely: { affection: 0, trust: 0, fear: 0, hope: -10, halfLifeHours: 72 },
    'at-peace': { affection: 0, trust: 0, fear: 0, hope: 10, halfLifeHours: 72 },
    'found-weapon': { affection: 0, trust: 0, fear: 0, hope: 8, halfLifeHours: 48 },
    'stocked-up': { affection: 0, trust: 0, fear: 0, hope: 12, halfLifeHours: 36 },
    'holed-up': { affection: 0, trust: 0, fear: 0, hope: 5, halfLifeHours: 24 },
    'searched-for': { affection: 0, trust: 0, fear: 0, hope: -8, halfLifeHours: 48 },
    'scouted-coast': { affection: 0, trust: 0, fear: 0, hope: 5, halfLifeHours: 24 },
    'watched-base': { affection: 0, trust: 0, fear: 0, hope: -4, halfLifeHours: 24 },
  },
} as const;

/** Placeholder: what people go through by themselves, and what it does to them. */
export const lives = {
  /** How much some things change someone's personality for good. */
  shifts: {
    robbed: { trait: 'trusting', by: -8 },
    'stole-food': { trait: 'trusting', by: -12 },
    'slipped-away': { trait: 'trusting', by: -5 },
    'gave-last-food': { trait: 'generous', by: 8 },
    'shared-food': { trait: 'trusting', by: 4 },
    'close-call': { trait: 'calm', by: -4 },
    'saved-by-food': { trait: 'calm', by: 4 },
  },
  /** Towards attacking anyone at all, for each time that it happens. It never wears off. */
  hardening: {
    /** How long it takes to count in full, growing evenly from nothing. */
    sinksInHours: 72,
    points: { attacked: 200, robbed: 115, 'stole-food': 130, 'robbed-by': 115, threatened: 70, 'killed-companion': 200 },
    /** For each point that these are above ordinary, taken together, this much less in percent. */
    gentle: ['generous', 'trusting', 'calm'],
    gentlePercent: 40,
  },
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
  /** Hours before the same thing is worth remembering again. Everything else always is. */
  againAfterHours: {
    'found-weapon': 72,
    'stocked-up': 48,
    starving: 36,
    'already-searched': 48,
    'holed-up': 36,
    'scouted-coast': 30,
    'watched-base': 30,
  },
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
