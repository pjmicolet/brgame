import type { ExperienceKind } from './memories.ts';
import type { ContestantId, Ticks } from './world.ts';

/** What makes someone who they are. Each runs from 0 to 100, where 50 is ordinary. */
export type Trait = 'empathy' | 'aggression' | 'determinism' | 'temptation';
export type Traits = Readonly<Record<Trait, number>>;

/** What follows from the traits, but can also be changed by itself. */
export type Characteristic = 'honesty';
export type Quality = Trait | Characteristic;

/** The traits of before the bases, for decisions that still read them. To be removed in #166. */
export type FormerTrait = 'loyal' | 'generous' | 'bold' | 'calm' | 'trusting' | 'honest';

export type BaseKind =
  | 'ordinary'
  | 'protector'
  | 'opportunist'
  | 'hothead'
  | 'frightened'
  | 'obsessive'
  | 'pacifist'
  | 'killer'
  | 'joker';

/** From what someone did for a living. */
export type JobModifier = 'nurse' | 'teacher' | 'guard' | 'inspector' | 'haggler';
/** From what happened to them before all this, or what they made of it. */
export type DrawnModifier = 'liar' | 'refuses-to-kill' | 'brawler' | 'gambler' | 'betrayed' | 'steeled' | 'shaken';
/** From what happened to them during the run. */
export type LivedModifier = 'treated-well' | 'wronged' | 'relieved' | 'rattled';
export type ModifierKind = JobModifier | DrawnModifier | LivedModifier;

export type Cause =
  /** The part of their past that tells of it. */
  | { type: 'past'; told: 'job' | 'belief' }
  | { type: 'experience'; kind: ExperienceKind; who: ContestantId | null };

/** Something that makes someone differ from their base. It is in force for as long as they have it. */
export interface Modifier {
  kind: ModifierKind;
  cause: Cause;
  gained: Ticks;
  /** Null if it stays for good. */
  until: Ticks | null;
  /** Of what the config says it changes. */
  percent: number;
}
