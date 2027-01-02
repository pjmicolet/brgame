import type { ExperienceKind } from './memories.ts';
import type { ContestantId, Ticks } from './world.ts';

/** What makes someone who they are. Each runs from 0 to 100, where 50 is ordinary. */
export type Trait = 'empathy' | 'aggression' | 'determinism' | 'temptation';
export type Traits = Readonly<Record<Trait, number>>;

/** What follows from the traits, but can also be changed by itself. */
export type Characteristic = 'honesty';
export type Quality = Trait | Characteristic;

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
/** What happened to them during the run. */
export type EventCategory =
  | 'violence-suffered'
  | 'violence-seen'
  | 'loss'
  | 'betrayal'
  | 'kindness'
  | 'hardship'
  | 'good-deed'
  | 'bad-deed';

/** From what happened to them, and for some categories from how it ended. */
export type LivedModifier =
  | 'violence-fought-off'
  /** They ran, gave in, or could do nothing about it. */
  | 'violence-given-in-to'
  | 'violence-seen-together'
  | 'violence-seen-alone'
  /** They know who did it. */
  | 'loss-blamed'
  | 'loss-grieved'
  | 'betrayal'
  | 'kindness'
  | 'hardship'
  | 'good-deed'
  | 'bad-deed';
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
