import type { PlainItemType } from '../items.ts';
import type { BaseKind, DrawnModifier, JobModifier, Traits } from './character.ts';
import type { Feeling, GoalKind, Sex } from './people.ts';
import type { LargeKind, SiteKind } from './world.ts';

/** Column and row in `SmallScene.land`, from its north-west corner. */
export type PlaceInScene = readonly [x: number, y: number];

/** How far the run is. */
export type SceneStage = 'start' | 'middle' | 'end';

/** A few people and things on a patch of land. Everything that is left out has a default: see doc/events.md. */
export interface SmallScene {
  /** From north to south, in the letters of `TERRAIN_CODES`. Around it is sea. */
  land?: readonly string[];
  stage?: SceneStage;
  /** Wins over the day of the stage. */
  day?: number;
  /** On a 24-hour clock. The hours before dawn are the end of the day, as everywhere. */
  hour?: number;
  player?: { at?: PlaceInScene; items?: readonly PlainItemType[] };
  people: readonly PersonInScene[];
  things?: readonly ThingInScene[];
  /** The areas around these places are closed already, or close at the next dawn. Without any, none ever close. */
  zones?: { active?: readonly PlaceInScene[]; announced?: readonly PlaceInScene[] };
}

export interface PersonInScene {
  /** A given name, or that and a family name. */
  name: string;
  sex?: Sex;
  base?: BaseKind;
  traits?: Partial<Traits>;
  modifiers?: readonly (JobModifier | DrawnModifier)[];
  goal?: GoalKind;
  /** The name of whom they want to find or get even with, or `player`. */
  target?: string;
  /** How much their goal drives them, from 0 to 100. */
  strength?: number;
  items?: readonly PlainItemType[];
  at?: PlaceInScene;
  /** By name, or `player`. */
  feels?: Readonly<Record<string, Partial<Feeling>>>;
}

export type OrdinarySite = Exclude<SiteKind, LargeKind | 'base'>;

export type ThingInScene =
  /** Lies in the site at that place. Without one, in a crate that everyone knows of. */
  | { item: PlainItemType; at: PlaceInScene }
  /** `items` is everything in it. */
  | { site: OrdinarySite; at: PlaceInScene; items?: readonly PlainItemType[] }
  | { site: LargeKind; at: PlaceInScene };
