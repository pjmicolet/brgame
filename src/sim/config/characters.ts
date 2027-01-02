import type { BaseKind, Characteristic, DrawnModifier, GoalKind, ModifierKind, Quality, Trait } from '../types.ts';

/** Placeholder: the kinds of people there are, and what makes them differ from their kind. */

export interface Range {
  readonly min: number;
  readonly max: number;
}

interface Base {
  /** How many there are in a full run. */
  readonly number: Range;
  readonly traits: Readonly<Record<Trait, Range>>;
  /** How common each goal is that is not about anyone else on the island. */
  readonly goals: Readonly<Partial<Record<GoalKind, number>>>;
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
    goals: { survive: 4, home: 3, refuse: 1, company: 3, escape: 2, truth: 2 },
  },
  protector: {
    number: { min: 5, max: 9 },
    traits: { empathy: HIGH, aggression: MIDDLE, determinism: HIGH, temptation: LOW },
    goals: { survive: 1, home: 3, refuse: 2, company: 3, truth: 1 },
  },
  opportunist: {
    number: { min: 5, max: 9 },
    traits: { empathy: LOW, aggression: LOW_TO_MIDDLE, determinism: MIDDLE, temptation: HIGH },
    goals: { survive: 5, escape: 4 },
  },
  hothead: {
    number: { min: 4, max: 8 },
    traits: { empathy: MIDDLE, aggression: HIGH, determinism: LOW, temptation: MIDDLE },
    goals: { survive: 3, home: 1, escape: 3, truth: 2 },
  },
  frightened: {
    number: { min: 4, max: 8 },
    traits: { empathy: MIDDLE, aggression: LOW, determinism: LOW, temptation: MIDDLE_TO_HIGH },
    goals: { survive: 3, home: 2, refuse: 3, company: 4 },
  },
  obsessive: {
    number: { min: 3, max: 5 },
    traits: { empathy: LOW_TO_MIDDLE, aggression: MIDDLE, determinism: VERY_HIGH, temptation: LOW },
    goals: { home: 2, escape: 4, truth: 4 },
  },
  pacifist: {
    number: { min: 2, max: 4 },
    traits: { empathy: HIGH, aggression: VERY_LOW, determinism: HIGH, temptation: LOW },
    goals: { home: 1, refuse: 4, company: 1, truth: 1 },
    refusesToKill: true,
  },
  /** `killers.number` says how many there are. */
  killer: {
    number: NOT_DRAWN,
    traits: { empathy: VERY_LOW, aggression: VERY_HIGH, determinism: VERY_HIGH, temptation: LOW },
    goals: { survive: 1 },
  },
  joker: {
    number: { min: 1, max: 1 },
    traits: { empathy: ANY, aggression: ANY, determinism: ANY, temptation: ANY },
    goals: { survive: 1, home: 1, refuse: 1, company: 1, escape: 1, truth: 1 },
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
