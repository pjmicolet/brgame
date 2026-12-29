/** Every tunable number in the sim. Values marked "placeholder" are not in doc/design.md. */
export const CONFIG = {
  time: {
    /** One tick is one second, so a single step (1/8 hour) is a whole number of ticks. */
    ticksPerHour: 3600,
    hoursPerDay: 24,
    /** Placeholder: hour of the day when the run starts and each new day begins. */
    dawnHour: 6,
    /** Placeholder: hour of the day when night falls. */
    duskHour: 20,
  },
  run: {
    /** Collars detonate at the end of the last day. */
    days: 7,
  },
  start: {
    /** Placeholder: time between one contestant leaving the base and the next. */
    departureGapMinutes: 5,
    /** Placeholder: items of food that each contestant leaves with. */
    food: 2,
  },
  /** Placeholder: chances of each item, relative to the others in the same table. */
  items: {
    /** The one random item that each contestant leaves with. */
    bag: [
      { type: 'gun', weight: 2 },
      { type: 'crossbow', weight: 2 },
      { type: 'axe', weight: 3 },
      { type: 'sickle', weight: 4 },
      { type: 'knife', weight: 5 },
      { type: 'bat', weight: 5 },
      { type: 'frying-pan', weight: 5 },
      { type: 'fork', weight: 5 },
      { type: 'pot-lid', weight: 5 },
      { type: 'binoculars', weight: 2 },
      { type: 'torch', weight: 3 },
      { type: 'rope', weight: 3 },
      { type: 'whistle', weight: 2 },
    ],
    /** Weapons lying around in lots. */
    lot: [
      { type: 'axe', weight: 1 },
      { type: 'sickle', weight: 2 },
      { type: 'knife', weight: 3 },
      { type: 'bat', weight: 3 },
      { type: 'frying-pan', weight: 3 },
    ],
    cache: [
      { type: 'gun', weight: 2 },
      { type: 'crossbow', weight: 3 },
      { type: 'axe', weight: 3 },
      { type: 'knife', weight: 3 },
    ],
  },
  zones: {
    /** Share of land quadrants closed on each day, from day 1. */
    closedPercentByDay: [0, 6, 12, 22, 31, 44, 56],
    /**
     * Placeholder: sleep that must still fit in the day for someone at the slowest speed walking
     * out of a closing zone. In hours at full health, so it takes that person twice as long.
     */
    escapeSleepHours: 8,
    /** Placeholder: full draws to try before settling for fewer zones. */
    drawAttempts: 20,
    /** The area with the hospital never closes on the days up to this one. */
    hospitalOpenDays: 3,
  },
  actions: {
    walkTilesPerHour: 8,
    scanHours: 1,
    restHours: 1,
    /** Placeholder. */
    eatHours: 1 / 6,
    /** Placeholder: longest sleep that can be chosen in one action. */
    maxSleepHours: 10,
  },
  injury: {
    /** Placeholder: at or below this percentage of full health, actions take double time. */
    slowestHealthPercent: 10,
  },
  /** The odds and ranges in this block and the next two are at 100% perception. */
  locations: {
    /** Placeholder: to go in or out, or from one room to another. */
    moveMinutes: 1,
    /** Placeholder: to open one thing and look through it. */
    inspectMinutes: 10,
    /** Placeholder: rooms in a building, inclusive. */
    rooms: { min: 1, max: 4 },
    /** Placeholder: things in each room, and in an outdoor place, inclusive. */
    thingsPerRoom: { min: 4, max: 5 },
    thingsOutdoors: { min: 5, max: 7 },
    /** Placeholder: chance that a room has a window or back door to get out by. */
    secondExitPercent: 40,
    /** Placeholder: chance that an item is well hidden, and the odds of finding it when it is. */
    wellHiddenPercent: 50,
    wellHiddenFindPercent: 70,
    /** Placeholder: odds of noticing each hidden site this close, each time something is inspected. */
    discoverPercent: 20,
    nearbyRange: 2,
  },
  hospital: {
    /** Placeholder: chance that there is a back door. */
    backDoorPercent: 50,
    /** Placeholder: companions this much slower than whoever leads them, as extra time, still keep up. */
    keepPacePercent: 25,
    /**
     * Placeholder: takes the place of `contact.openPercent.room` for someone who slips away through a door.
     * With this, someone awake and rested by day, with average Survival, notices it half the time.
     */
    slipAwayOpenPercent: 143,
    /** Placeholder: running away from room to room. */
    chase: {
      /** Chance to be caught in each room, and what it changes if one is slowed down more than the other. */
      caught: { percent: 24, slowedPercent: 50, least: 5, most: 85 },
      /** Chance to be lost in the first room. In the second it is twice that, and so on. */
      lostPercent: 7,
      /** Nobody runs after someone for longer than this. */
      mostRooms: 8,
      /** Chance to hear someone who is after them in each room, for ordinary perception. */
      hearPercent: 55,
      /** Someone who lets go of it stays where they are for so long, rather than walk into the other after all. */
      pauseMinutes: 5,
      /** Nobody goes after anyone, or takes a way round, when their area closes within this time. */
      closingHours: 2,
      /** Whether to go after someone. Comes on top of `violence.attack`, and as there, zero or more means yes. */
      weigh: {
        reluctance: -8,
        /** Of the health they have lost below `violence.stop.hurtBelow`. */
        hurtPercent: -130,
        /** Of what fear does as in `social.feelingPercent`. */
        fearPercent: 100,
        /** If only the other is as slowed down as can be, or only they are. */
        slowed: 30,
        perRoom: -5,
      },
    },
  },
  scan: {
    /** Placeholder: tiles. */
    range: 8,
    /** Placeholder: chance of finding each hidden site in range. */
    findPercent: 60,
  },
  forage: {
    /** Placeholder: chance that there is food somewhere on a tile. It is always well hidden. */
    presentPercent: { forest: 50, field: 29 },
    /** Placeholder: tiles around a find that are used up along with it. */
    spotRange: 3,
    /** Placeholder: hours before used-up ground has food again. */
    recoveryHours: 48,
  },
  rest: {
    /** Placeholder: health regained per rest, unless starving. */
    healing: 5,
  },
  sleep: {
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
    /**
     * Placeholder: length of a collapse, in hours at full health. Must not exceed
     * `zones.escapeSleepHours`, or someone who collapses could be unable to leave a closing zone.
     */
    collapseHours: 8,
    /** Placeholder: least time that someone woken by an announcement stays up before collapsing. */
    wokenGraceHours: 4,
  },
  hunger: {
    /** Placeholder: hours that a contestant who is completely full lasts. Everyone starts full. */
    fullHours: 24,
    /** Placeholder: hours that one item of food adds, up to being full. */
    hoursPerFood: 10,
    /** Placeholder: after that, hours it takes to lose each point of health. */
    hoursPerHealthLost: 1,
  },
  perception: {
    /** Placeholder: percent at zero Survival. */
    basePercent: 50,
    /** Placeholder: percent added by each point of Survival. */
    percentPerSurvival: 10,
    /** Placeholder: share lost just before collapsing. */
    tiredLossPercent: 50,
    /** Placeholder: share lost at night. */
    nightLossPercent: 40,
  },
  map: {
    /** Quadrants along each side of the island. */
    quadrants: 8,
    /** Tiles along each side of a quadrant. */
    quadrantTiles: 16,
    /** Tiles at the outer edge that are always sea. */
    seaBorder: 2,
    /** Placeholder: share of all tiles that start as land, before stray islets are removed. */
    landShare: 0.55,
    /** Placeholder: share of land, from the top down, that is impassable mountain. */
    mountainShare: 0.05,
    /** Placeholder: share of land, below the mountains, that is hills. */
    hillShare: 0.15,
    /** Placeholder: share of land wet enough for forest. */
    forestShare: 0.35,
    /** Placeholder: tiles between noise lattice points, coarsest first. */
    noiseScales: [32, 16, 8],
    /** Placeholder: how strongly land gathers in the middle of the map. */
    centrePull: 1.2,
  },
  sites: {
    /** Placeholder: how many of each site are placed. */
    counts: { lot: 24, cache: 16, food: 40 },
    /** Placeholder: preferred least walking-grid distance between any two sites. */
    spacing: 6,
    /** Placeholder: items in each lot, inclusive. Each is food or a weapon. */
    lotItems: { min: 1, max: 3 },
    /** Placeholder: chance in percent that a lot item is food rather than a weapon. */
    lotFoodPercent: 80,
    /** Placeholder: weapons in each cache, inclusive. */
    cacheItems: { min: 1, max: 2 },
    /** Placeholder: food in each food source, inclusive. */
    foodItems: { min: 1, max: 3 },
  },
  cast: {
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
  },
  contact: {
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
      hiding: 20,
    },
    /** Placeholder: how much the ground they are on lets others see. A room is small. */
    openPercent: { field: 100, beach: 110, hill: 90, forest: 55, sea: 0, mountain: 0, room: 350 },
  },
  /** Placeholder: everything about encounters of the player. */
  encounters: {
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
      trustingPercent: 60,
      /** On top of what they feel, as in `social.feelingPercent`. */
      goals: { survive: -12, home: 0, refuse: -5, protect: 5, company: 20, escape: 5, truth: 15, score: -5 },
      noFood: 15,
      /** How often someone who will not talk leaves without a word. */
      silentPercent: 12,
      /** How readily they answer each question. */
      name: 20,
      seen: 8,
      honestPercent: 30,
      /** From this generous on, they tell of hidden places that they have yet to search. */
      placesFromGenerous: 55,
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
        /** After a warning: towards attacking, by how they come across and with more for the bold, and towards leaving. */
        attack: { hard: 18, plain: 10, frightened: -30, friendly: -30, grieving: -30 },
        attackBoldPercent: 90,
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
        frightened: { boldBelow: 33, nervousBoldBelow: 50, calmBelow: 35 },
        hard: { trustingBelow: 45, boldFrom: 48 },
        friendly: { trustingFrom: 56, generousFrom: 40 },
      },
    },
  },
  /** Placeholder: what the player takes on for others. As in `social`, points add up and zero or more means yes. */
  goals: {
    /** Sightings from before that the player thinks back to when they are told whom to find. */
    sightingsRecalled: 2,
    /** How much better they notice the person they look for, or for the player, anyone who fits. */
    lookoutPercent: 250,
    /** The two have found each other when both are this close to the player, and to each other. */
    reunionSteps: 3,
    /** How long someone stays around for word, and how far they stray. */
    waitHours: 24,
    waitSteps: 3,
    wait: { ready: 4, calmPercent: 40, trustingPercent: 30 },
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
      calmPercent: 25,
      trustingPercent: 25,
    },
  },
  /** Placeholder: everything about fighting. Two people take turns, one move each. */
  fighting: {
    /** What a gun or crossbow is loaded with. There is no way to get more. */
    shots: { gun: 5, crossbow: 4 },
    /** Chance to hit in percent, and health lost, for someone of ordinary skill. */
    weapons: {
      gun: { hit: 72, damage: 44 },
      crossbow: { hit: 64, damage: 37 },
      axe: { hit: 60, damage: 33 },
      sickle: { hit: 66, damage: 27 },
      knife: { hit: 70, damage: 25 },
      bat: { hit: 70, damage: 23 },
      'frying-pan': { hit: 68, damage: 18 },
      fork: { hit: 70, damage: 16 },
      'pot-lid': { hit: 66, damage: 13 },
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
    /** From how much of full health lost a blow looks solid or heavy. */
    solidFromPercent: 12,
    heavyFromPercent: 25,
    /** Chance of getting away, and what being slowed down oneself, or the other, changes. */
    flee: { percent: 40, slowedPercent: 40, least: 20, most: 95 },
    /** Neither can go on after this many turns. */
    mostTurns: 30,
    /** In steps. */
    shotsHeard: { range: 40, near: 16 },
    /** Companions this near, in steps, can take part in a fight. */
    joinRange: 3,
    /** Chance that someone who protects a companion takes a blow meant for them. */
    shieldPercent: 75,
  },
  /**
   * Placeholder: how NPCs decide about violence. As in `social`, points add up and zero or more
   * means yes.
   */
  violence: {
    /** On top of what they feel for each other: see `social.feelingPercent`. Fear does not count. */
    feelingPercent: 60,
    attack: {
      reluctance: -44,
      /** What the days running out add on each day, for someone ordinary. */
      byDay: [0, 0, 8, 28, 70, 130, 190],
      boldPercent: 35,
      generousPercent: -45,
      honestPercent: -15,
      trustingPercent: -25,
      /** Those who refuse to kill never attack anyone. */
      values: { family: -5, fairness: -18, 'own-life': 18 },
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
      /** Of `attack.byDay`. */
      timePercent: -40,
      /** Hurt below this share of full health. Each percent less adds this much, in percent. */
      hurtBelow: 60,
      hurtPercent: 150,
      perDoubling: 12,
      mostFromStrength: 24,
      boldPercent: -40,
      values: { family: 0, fairness: 0, 'no-killing': 18, 'own-life': 10 },
      goals: { survive: 0, home: 8, refuse: 25, protect: 0, company: 8, escape: 6, truth: 4, score: -10 },
      target: { score: -50, protect: 200 },
      wasAttacked: 12,
      outlook: { steady: 0, 'seek-company': 10, 'give-up': 0, 'take-risks': -18 },
    },
    /** They spare someone hurt below this share of full health, if kind enough or loath to kill. */
    spare: { belowPercent: 40, fromGenerous: 70 },
    /** What they expect from asking to stop, in percent, to weigh against running. */
    plea: { percent: 10, perConversation: 6, food: 15, giveFoodBelowPercent: 50 },
    /** Whether to stop when asked to. */
    truce: {
      reluctance: -40,
      perConversation: 6,
      food: 22,
      foodWhenHungry: 22,
      generousPercent: 35,
      boldPercent: -20,
      values: { family: 0, fairness: 12, 'no-killing': 60, 'own-life': 0 },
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
        loyalPercent: 60,
        boldPercent: 80,
        /** Only for those with the attacker. */
        generousPercent: -30,
        values: { family: 0, fairness: 0, 'no-killing': -30, 'own-life': -12 },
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
        /** For each companion who is out of the fight, and for how bold they are. */
        companionDown: 8,
        companionDownBoldPercent: 50,
        /** For staying with whoever they are up against already. */
        sticking: 10,
        outlook: { steady: 0, 'seek-company': 0, 'give-up': -15, 'take-risks': 14 },
      },
      /** Whether to run. */
      run: {
        reluctance: -30,
        loyalPercent: -60,
        boldPercent: -95,
        calmPercent: -25,
        values: { family: 0, fairness: 0, 'no-killing': 0, 'own-life': 14 },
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
        loyalPercent: 50,
        boldPercent: 30,
        values: { family: 4, fairness: 4, 'no-killing': 18, 'own-life': -20 },
        target: 70,
        inDangerPercent: 90,
        hurtPercent: -120,
        notTheirQuarrel: -30,
      },
      /** Whether to ask the others to stop. */
      plead: {
        reluctance: -26,
        generousPercent: 40,
        boldPercent: -20,
        perConversation: 4,
        values: { family: 0, fairness: 8, 'no-killing': 50, 'own-life': 0 },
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
      cheated: { readiness: 6, generousPercent: -60, noFood: 16, fairness: 14 },
    },
  },
  /** Placeholder: everything about who NPCs are. */
  character: {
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
  },
  /**
   * Placeholder: what each kind of memory does to feelings towards whoever it is about and to hope,
   * and how long until half is left.
   */
  memories: {
    most: 20,
    /** Something that keeps happening counts up to this many times. */
    mostTimes: 4,
    kinds: {
      'stood-by': { affection: 5, trust: 6, fear: -2, hope: 2, halfLifeHours: 96 },
      'shared-food': { affection: 12, trust: 10, fear: 0, hope: 12, halfLifeHours: 72 },
      attacked: { affection: -50, trust: -70, fear: 30, hope: -14, halfLifeHours: 120 },
      'attacked-companion': { affection: -30, trust: -40, fear: 20, hope: -6, halfLifeHours: 96 },
      'killed-companion': { affection: -80, trust: -90, fear: 40, hope: -16, halfLifeHours: 300 },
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
  },
  /** Placeholder: what people go through by themselves, and what it does to them. */
  lives: {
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
  },
  /**
   * Placeholder: revenge, on whoever hurt someone badly or killed one of their own. As in `social`,
   * points add up and zero or more means yes.
   */
  revenge: {
    /** Off, a wrong at most changes someone's goal, and nobody goes looking for anyone. */
    isOn: true,
    /** Hurt badly is losing at least this share of full health in one fight, in percent. */
    harmPercent: 25,
    /** Anyone less bold than this grows afraid instead. */
    timidBelow: 35,
    /** Whether to take it up, on top of what they feel for the other: see `violence.feelingPercent`. */
    takeUp: {
      hurt: -26,
      killed: -24,
      boldPercent: 100,
      loyalPercent: 40,
      /** For who started the fight, them or the other. */
      wasAttacked: 14,
      startedIt: -14,
      /** Of the harm beyond `harmPercent`. */
      morePercent: 60,
      /** Of what they felt for the dead, and for partners and family. */
      fondPercent: 40,
      kin: 20,
      values: { family: 0, fairness: 8, 'no-killing': -8, 'own-life': -6 },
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
    /** From this honest on, they admit that they gave the player away. */
    admitFromHonest: 45,
    /**
     * Whether someone who was asked about the player calls out to warn them, on top of what they feel
     * for the player. Those who dislike or fear the player this much never do, which
     * takes more than a poor first impression.
     */
    warn: {
      ready: 12,
      honestPercent: 40,
      generousPercent: 50,
      trustingPercent: 20,
      values: { family: 0, fairness: 15, 'no-killing': 15, 'own-life': -10 },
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
      calmPercent: 50,
      honestPercent: 40,
      trustingPercent: 30,
      boldPercent: -30,
      values: { family: 0, fairness: 16, 'no-killing': 200, 'own-life': -16 },
      startedIt: 16,
      kinds: { 'stole-food': 6, hurt: 0, 'killed-companion': -6, 'killed-kin': -16 },
    },
    /** Whether the player can talk them out of it, on top of what they feel by then: see `social.feelingPercent`. */
    peace: {
      kinds: { 'stole-food': 6, hurt: -25, 'killed-companion': -10, 'killed-kin': -50 },
      /** Of what the player said to them. */
      saidPercent: 60,
      perConversation: 4,
      generousPercent: 40,
      calmPercent: 30,
      boldPercent: -30,
      values: { family: 0, fairness: 10, 'no-killing': 18, 'own-life': -8 },
      startedIt: 22,
      /** Tired of it: for each hour since they set out. */
      perHour: 0.4,
      mostForHours: 20,
      /** Of the health they have lost below `violence.stop.hurtBelow`. */
      hurtPercent: 50,
      /** From this score on, they look as if they might. */
      tornFrom: -20,
    },
    /** How often those who refuse to kill come to have it out. After that they leave it at that. */
    mostConfrontations: 2,
  },
  /**
   * Placeholder: how NPCs decide about company. Everything that matters adds to or takes from a
   * score, and zero or more means yes. Percentages are of a trait's distance from 50, of a feeling
   * or of a memory's effect.
   */
  social: {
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
      trustingPercent: 45,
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
      honestPercent: 60,
      generousPercent: 40,
      noFood: 16,
      hungry: 22,
      fairness: -25,
      ownLife: 10,
      survive: 10,
      refuse: -15,
    },
    stay: {
      usedToCompany: 6,
      loyalPercent: 45,
      timidPercent: 25,
      hungry: -22,
      slowedDown: -28,
      /** A death read out draws the trusting closer and drives the others apart. */
      deathPercent: 35,
      clash: -16,
      /** For each item of food more that someone else has, up to a few, to those who would steal. */
      temptation: -20,
      temptingItems: 3,
    },
    /** Pressure is nothing up to this day, and grows evenly to all of it on the last. */
    pressure: { fromDay: 2, most: -62, ownLifePercent: 135, noKillingPercent: 60 },
    share: { stranger: -16, companion: 16, generousPercent: 80, plenty: 20, last: -24, hungry: -18, fairness: 18, ownLife: -10 },
    /** Above this, unhappiness only leads to an argument. */
    argueFrom: -14,
    /** Below this honesty they leave without a word, and below the next they may take food along. */
    openFromHonest: 50,
    stealBelow: { honest: 45, generous: 62, affection: 45 },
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
  },
  /** Placeholder: everything about how NPCs behave. */
  npc: {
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
  },
  contestant: {
    /** Placeholder: the player, until character creation is designed. */
    name: { given: 'Alex', family: 'Reed' },
    age: 30,
    sex: 'female',
    maxHealth: 100,
    /** Placeholder: the player's value for every stat. */
    stat: 5,
  },
  /** Placeholder: the debug scenarios in scenarios.ts. */
  scenarios: {
    /** What companions feel for each other after some time together. */
    companionship: { affection: 40, trust: 45, fear: 0 },
    /** Hours after the start of the run. */
    dayHours: 8,
    nightHours: 16,
    asleepHours: 20,
    /** How long before the dawn of day 2, and how long the player has been up by then. */
    beforeDawnMinutes: 10,
    beforeDawnAwakeHours: 2,
    /** How long the player has slept when they are attacked. */
    sleptHours: 3,
    /** How long someone who has not noticed the player has been busy. */
    busyMinutes: 20,
    /** How far off the person is whom someone looks for, in steps, and how long ago the player promised to help. */
    soughtFar: { min: 12, max: 25 },
    soughtNear: { min: 5, max: 9 },
    promisedHoursAgo: 3,
    /** How long ago someone turned the player down. */
    refusedHoursAgo: 1,
    /** How long ago the player hurt someone who is after them now, how badly in percent, and how many hours the others are out by then. */
    grudge: { hoursAgo: 10, harmPercent: 45, hours: 13 },
    /** How long ago someone was last seen whom a hunter asks about. */
    sightingHoursAgo: 2,
    /** How far off that person is, in steps. If they are far, it is also further than `revenge.nearQuadrants`. */
    huntedFar: { min: 33, max: 80 },
    huntedNear: { min: 10, max: 24 },
    /** Short of joining a stranger by this much at most, someone will after a good conversation. */
    nearlyJoins: -12,
    /** Tries to get two people to notice each other in the way that was asked for. */
    attempts: 2000,
  },
  replay: {
    /** Placeholder: a replay file that asks for more contestants than this is refused. */
    maxContestants: 200,
  },
} as const;
