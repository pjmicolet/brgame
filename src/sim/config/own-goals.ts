import type { GoalKind, GoalReason } from '../types.ts';

/** Placeholder: what people's own goals do to their decisions. `CONFIG.goals` is what the player takes on. */

/** Decisions that a goal speaks for or against. See the rules of each for the rest that counts. */
export type Weighed =
  | 'join' | 'stay' | 'share' | 'rob' | 'talk' | 'beFound'
  | 'attack' | 'stop' | 'truce' | 'avenge'
  | 'strike' | 'run' | 'shield'
  | 'ambush' | 'lookAround' | 'giveUp' | 'seekCompany';

type Points = Readonly<Partial<Record<Weighed, number>>>;

interface OwnGoal {
  /** How much of the pressure of time it lets in. */
  readonly pressurePercent: number;
  /** Items of food they want to carry, on top of what their temperament asks for. */
  readonly foodWanted: number;
  readonly points: Points;
  /** Instead of `points`, if the decision is about the person that the goal is about. Only goals with this have a target. */
  readonly target?: Points;
}

/** All of it is for a strength of 50, and in proportion for any other. */
const kinds: Readonly<Record<GoalKind, OwnGoal>> = {
  survive: {
    pressurePercent: 130,
    foodWanted: 2,
    points: { join: -15, stay: -22, share: -20, rob: 10, talk: -12, attack: 24, strike: -8, run: 8, ambush: 20 },
  },
  leave: {
    pressurePercent: 75,
    foodWanted: 0,
    points: { join: 8, stay: 4, share: 3, talk: 10, attack: -8, stop: 5, avenge: -6, run: 2 },
  },
  find: {
    pressurePercent: 80,
    foodWanted: 1,
    points: { join: -12, stay: -12, share: -10, talk: 5, giveUp: -25 },
    // To avenge them is about whoever they looked for, and not about the killer.
    target: { join: 60, stay: 60, share: 60, beFound: 60, attack: -200, stop: 200, truce: 200, avenge: 20, strike: 80, run: -200, shield: 70 },
  },
  kill: {
    pressurePercent: 100,
    foodWanted: 0,
    points: { join: -12, stay: -12, share: -5, talk: -5, stop: -10, run: -6 },
    target: { join: -80, stay: -80, share: -80, beFound: -80, attack: 90, stop: -50, truce: -90, strike: 80 },
  },
  recover: {
    pressurePercent: 100,
    foodWanted: 0,
    points: {},
  },
  company: {
    pressurePercent: 25,
    foodWanted: 0,
    points: { join: 22, stay: 22, share: 10, talk: 20, attack: -30, stop: 8, avenge: -5, strike: 8, run: -8, seekCompany: 25 },
  },
  'stop-killing': {
    pressurePercent: 40,
    foodWanted: 0,
    points: { join: -12, stay: 6, share: 10, rob: -15, talk: -5, attack: -60, stop: 25, avenge: -15, strike: -25, run: 8, lookAround: -30 },
  },
};

/** Added to the points of the goal. */
const reasons: Readonly<Record<GoalReason, Points>> = {
  itself: {},
  home: { lookAround: -30, giveUp: -25 },
  answers: { lookAround: 25 },
};

export const ownGoals = { kinds, reasons };
