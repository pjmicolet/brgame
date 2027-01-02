export const contact = {
  /** Placeholder: tiles within which two contestants can notice each other. */
  distance: 1,
  /** Placeholder: tiles beyond which a meeting is over. */
  endDistance: 8,
  /** Placeholder: odds of noticing someone who walks past in the open, at 100% perception. */
  noticePercent: 70,
  /** Placeholder: the odds never go above this. */
  mostPercent: 95,
  /** Placeholder: how what they are doing changes the odds of being noticed. */
  conspicuousPercent: {
    leavingBase: 130,
    walking: 100,
    searching: 60,
    resting: 45,
    sleeping: 30,
    /** Trying not to be seen. */
    watching: 35,
    slippingAway: 50,
    sneakingPast: 65,
    hiding: 20,
  },
  /** Placeholder: how much the ground they are on lets others see. A room is small. */
  openPercent: { field: 100, beach: 110, hill: 90, forest: 55, sea: 0, mountain: 0, room: 350 },
} as const;

/** Placeholder: everything about encounters of the player. */
export const encounters = {
  /** Around the base, sightings are only reported. In steps. */
  baseRange: 3,
  watchMinutes: 3,
  hideMinutes: 10,
  /** How far someone goes to get away from someone else. */
  getAwaySteps: 3,
  /** Steps within which companions of the other person can be seen. */
  companionRange: 3,
  /** How hurt someone looks, by the percentage of health they have left. */
  looks: { unhurtFrom: 80, hurtFrom: 50, badlyHurtFrom: 25 },
  /** Sightings of others are worth telling for this long. */
  newsHours: 36,
  /** How NPCs decide whether to talk, and to answer. Like `social`, zero or more means yes. */
  talk: {
    willing: 22,
    empathyPercent: 40,
    aggressionPercent: -30,
    /** On top of what they feel, as in `social.feelingPercent`. */
    goals: { survive: -12, home: 0, refuse: -5, protect: 5, company: 20, escape: 5, truth: 15, score: -5 },
    noFood: 15,
    /** How often someone who will not talk leaves without a word. */
    silentPercent: 12,
    /** How readily they answer each question. */
    name: 20,
    seen: 8,
    honestyPercent: 30,
    /** From this much empathy on, they tell of hidden places that they have yet to search. */
    placesFromEmpathy: 55,
  },
  /** Whether someone who is spoken to while unaware takes alarm, and what they do then. */
  alarm: {
    /** By how they were spoken to. */
    startled: -8,
    'startled-close-by': 12,
    asleep: 12,
    armed: 14,
    empathyPercent: -30,
    aggressionPercent: 50,
    determinismPercent: -50,
    /** For those they knew and liked before, and those they are fond of. */
    familiar: -60,
    /** From this score on, those who do not stand up to it run. */
    runsFrom: 22,
    /** Whether they raise a weapon, if they have one. */
    raise: { reluctance: -6, aggressionPercent: 80, determinismPercent: 25, perDoubling: 12, mostFromStrength: 24 },
    /** Towards talking, afterwards. */
    talk: { 'backs-off': -12, 'raises-weapon': -28 },
  },
  /** From when on feelings show in `EncounterView.mood`. */
  mood: {
    /** Score of `weighAttacking`, face to face. At zero they attack, so those above this hold back only just. */
    aggressiveFrom: -26,
    /** Fear of the player. */
    scaredFrom: 30,
    /** Trust in the player, at most. */
    suspiciousUpTo: -16,
  },
  /** Conversations. What the lines themselves do to feelings is in `dialogue/`. */
  conversation: {
    mostLines: 4,
    /** Someone who is asked to join a stranger thinks twice, on top of `social.join`. */
    askedByStranger: -18,
    /** How much what was said counts, on top of the feelings that it leaves behind. */
    saidPercent: 60,
    /** The share of what was said in earlier conversations that still counts. */
    earlierPercent: 50,
    /** Short of joining by no more than this is "not yet". */
    notYetFrom: -22,
    /** Hours before it makes sense to ask again. */
    askAgainHours: { 'not-yet': 6, refuses: 48 },
    /** Asking again before then, with nothing changed. */
    insisting: {
      /** What it does to how they feel, each time. */
      feels: { affection: -10, trust: -8, fear: 0 },
      frightenedFeels: { affection: -4, trust: -6, fear: 14 },
      /** Chance that it wears someone down, and how much closer to yes that brings them. */
      wornDownPercent: 15,
      wornDown: 8,
      /** After a warning: towards attacking, by how they come across and by their traits, and towards leaving. */
      attack: { hard: 18, plain: 10, frightened: -30, friendly: -30, grieving: -30 },
      attackTraits: { aggressionPercent: 90, determinismPercent: 25 },
      leave: -55,
      /** Those who are grieving have not the strength to go. */
      grieving: 95,
    },
    /** How much harsh words count towards attacking and leaving, and the most they can add. */
    provokedPercent: 130,
    mostProvoked: 60,
    /** Someone who walked up to the player is slower to leave. */
    cameToTalk: 25,
    /** From which Conversation on hints are clear, or at least vague. */
    clearHintsFrom: 7,
    vagueHintsFrom: 4,
    /** Scores at which people look as if they might attack, or leave. */
    looksHostileFrom: -18,
    looksAwayBelow: 10,
    /** What counts as low and high in conditions. */
    traits: { low: 35, high: 65 },
    feelings: { affection: { low: -10, high: 20 }, trust: { low: -10, high: 20 }, fear: { low: 8, high: 25 } },
    /** Who comes across as what. Checked in this order, after grief. */
    manners: {
      frightened: { belowAggression: 34 },
      hard: { fromAggression: 43, belowEmpathy: 50 },
      friendly: { fromEmpathy: 61 },
    },
  },
} as const;

/** Placeholder: what the player takes on for others. As in `social`, points add up and zero or more means yes. */
export const goals = {
  /** Sightings from before that the player thinks back to when they are told whom to find. */
  sightingsRecalled: 2,
  /** How much better they notice the person they look for, or for the player, anyone who fits. */
  lookoutPercent: 250,
  /** The two have found each other when both are this close to the player, and to each other. */
  reunionSteps: 3,
  /** How long someone stays around for word, and how far they stray. */
  waitHours: 24,
  waitSteps: 3,
  wait: { ready: 4, empathyPercent: 20, aggressionPercent: -35, determinismPercent: 30 },
  /** On top of joining, for someone who was told that a person they care about is looking for them. */
  toTheirOwn: 35,
  /** Whether someone wants to be found, on top of what they feel for the one who looks for them. */
  beFound: { familiar: 6, score: -80, protect: 60 },
  /** How the one who asked takes the news, on top of what they feel for the player. */
  news: {
    glad: 35,
    met: 28,
    unwilling: -4,
    dead: 6,
    killed: -70,
    'given-up': -18,
    'known-dead': 4,
    empathyPercent: 20,
    aggressionPercent: -25,
    determinismPercent: 20,
  },
} as const;
