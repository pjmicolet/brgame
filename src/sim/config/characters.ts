import type { BaseKind, Characteristic, DrawnModifier, GoalKind, GoalReason, ModifierKind, Quality, Trait } from '../types.ts';

/** Placeholder: the kinds of people there are, and what makes them differ from their kind. */

export interface Range {
  readonly min: number;
  readonly max: number;
}

interface BaseGoals {
  readonly strength: Range;
  /** How common each goal is that is not about anyone else on the island, and for which reason. */
  readonly kinds: Readonly<Partial<Record<GoalKind, Readonly<Partial<Record<GoalReason, number>>>>>>;
}

interface Base {
  /** How many there are in a full run. */
  readonly number: Range;
  readonly traits: Readonly<Record<Trait, Range>>;
  readonly goals: BaseGoals | null;
  readonly refusesToKill?: true;
}

const VERY_LOW = { min: 5, max: 20 };
const LOW = { min: 10, max: 40 };
const LOW_TO_MIDDLE = { min: 20, max: 60 };
const MIDDLE = { min: 35, max: 65 };
const MIDDLE_TO_HIGH = { min: 40, max: 80 };
const HIGH = { min: 60, max: 90 };
const VERY_HIGH = { min: 80, max: 95 };
const ANY = { min: 5, max: 95 };

const NOT_DRAWN = { min: 0, max: 0 };

export const bases: Readonly<Record<BaseKind, Base>> = {
  /** Everyone who is nothing else, so about 15, of whom the killers are taken. */
  ordinary: {
    number: NOT_DRAWN,
    traits: { empathy: MIDDLE, aggression: LOW_TO_MIDDLE, determinism: MIDDLE, temptation: MIDDLE },
    goals: { strength: MIDDLE, kinds: { survive: { itself: 4, home: 1 }, leave: { itself: 2, home: 2, answers: 2 }, company: { itself: 3 }, 'stop-killing': { itself: 1 } } },
  },
  protector: {
    number: { min: 5, max: 9 },
    traits: { empathy: HIGH, aggression: MIDDLE, determinism: HIGH, temptation: LOW },
    goals: { strength: MIDDLE_TO_HIGH, kinds: { survive: { itself: 1, home: 2 }, leave: { home: 1, answers: 1 }, company: { itself: 3 }, 'stop-killing': { itself: 2 } } },
  },
  opportunist: {
    number: { min: 5, max: 9 },
    traits: { empathy: LOW, aggression: LOW_TO_MIDDLE, determinism: MIDDLE, temptation: HIGH },
    goals: { strength: MIDDLE, kinds: { survive: { itself: 5 }, leave: { itself: 4 } } },
  },
  hothead: {
    number: { min: 4, max: 8 },
    traits: { empathy: MIDDLE, aggression: HIGH, determinism: LOW, temptation: MIDDLE },
    goals: { strength: MIDDLE, kinds: { survive: { itself: 3, home: 1 }, leave: { itself: 3, answers: 2 } } },
  },
  frightened: {
    number: { min: 4, max: 8 },
    traits: { empathy: MIDDLE, aggression: LOW, determinism: LOW, temptation: MIDDLE_TO_HIGH },
    goals: { strength: LOW_TO_MIDDLE, kinds: { survive: { itself: 3, home: 2 }, company: { itself: 5 }, 'stop-killing': { itself: 2 } } },
  },
  obsessive: {
    number: { min: 3, max: 5 },
    traits: { empathy: LOW_TO_MIDDLE, aggression: MIDDLE, determinism: VERY_HIGH, temptation: LOW },
    goals: { strength: VERY_HIGH, kinds: { leave: { itself: 4, home: 2, answers: 4 } } },
  },
  pacifist: {
    number: { min: 2, max: 4 },
    traits: { empathy: HIGH, aggression: VERY_LOW, determinism: HIGH, temptation: LOW },
    goals: { strength: MIDDLE_TO_HIGH, kinds: { leave: { home: 1, answers: 1 }, company: { itself: 1 }, 'stop-killing': { itself: 4 } } },
    refusesToKill: true,
  },
  /** `killers.number` says how many there are. */
  killer: {
    number: NOT_DRAWN,
    traits: { empathy: VERY_LOW, aggression: VERY_HIGH, determinism: VERY_HIGH, temptation: LOW },
    goals: null,
  },
  joker: {
    number: { min: 1, max: 1 },
    traits: { empathy: ANY, aggression: ANY, determinism: ANY, temptation: ANY },
    goals: null,
  },
};

interface ModifierRule {
  readonly changes: Readonly<Partial<Record<Quality, number>>>;
  readonly refusesToKill?: true;
}

const kinds: Readonly<Record<ModifierKind, ModifierRule>> = {
  // From their job: see `gives` in past-texts.ts.
  nurse: { changes: { empathy: 20 } },
  teacher: { changes: { empathy: 10, determinism: 10 } },
  guard: { changes: { aggression: 10, determinism: 15 } },
  inspector: { changes: { honesty: 20 } },
  haggler: { changes: { temptation: 15 } },
  // From the rest of their past.
  liar: { changes: { honesty: -25 } },
  'refuses-to-kill': { changes: { aggression: -15 }, refusesToKill: true },
  brawler: { changes: { aggression: 20 } },
  gambler: { changes: { temptation: 20 } },
  betrayed: { changes: { empathy: -20 } },
  steeled: { changes: { determinism: 20 } },
  shaken: { changes: { determinism: -20 } },
  // From what happens during the run: see `gives` in experiences.ts. This is the most that each category changes in all.
  'violence-fought-off': { changes: { empathy: -40, aggression: 80, determinism: 15 } },
  'violence-given-in-to': { changes: { empathy: -35, aggression: -10, determinism: -20 } },
  'violence-seen-together': { changes: { empathy: -35, aggression: 80, determinism: -10 } },
  'violence-seen-alone': { changes: { empathy: -45, aggression: -10, determinism: -15 } },
  'loss-blamed': { changes: { empathy: -35, aggression: 60, determinism: 20 } },
  'loss-grieved': { changes: { empathy: 15, aggression: -10, determinism: -10 } },
  betrayal: { changes: { empathy: -35, aggression: 15, temptation: 15 } },
  kindness: { changes: { empathy: 35, aggression: -15, determinism: 10, temptation: -15 } },
  hardship: { changes: { empathy: -10, determinism: -25, temptation: 25 } },
  'good-deed': { changes: { empathy: 15, aggression: -10, determinism: 5, temptation: -10 } },
  'bad-deed': { changes: { empathy: -15, aggression: 10, determinism: 5, temptation: 10 } },
};

/** How many people in a full run have each of these from their past. */
const drawn: Readonly<Record<DrawnModifier, Range>> = {
  liar: { min: 2, max: 3 },
  'refuses-to-kill': { min: 1, max: 3 },
  brawler: { min: 2, max: 3 },
  gambler: { min: 2, max: 3 },
  betrayed: { min: 2, max: 3 },
  steeled: { min: 2, max: 3 },
  shaken: { min: 2, max: 3 },
};

export const modifiers = { kinds, drawn };

/** What follows from the traits: what each point that they are above ordinary adds to 50. */
export const formulas: Readonly<Record<Characteristic, Readonly<Partial<Record<Trait, number>>>>> = {
  honesty: { empathy: 0.6, temptation: -0.7 },
};
