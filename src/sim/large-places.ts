import { assert } from './assert.ts';
import { HARBOUR_PLACE } from './harbour.ts';
import { HOSPITAL_PLACE } from './hospital.ts';
import { LIGHTHOUSE_PLACE } from './lighthouse.ts';
import { MINE_PLACE } from './mine.ts';
import { POWER_STATION_PLACE } from './power-station.ts';
import { deriveRng, type Rng } from './rng.ts';
import type { LargeKind, LargeLook, LargePlace, PlaceKind, SiteKind } from './types.ts';

/** Places to walk through. Every island has one of each. New ones go at the end: see `largeRng`. */
export const LARGE_PLACES: Readonly<Record<LargeKind, LargePlace>> = {
  hospital: HOSPITAL_PLACE,
  mine: MINE_PLACE,
  'power-station': POWER_STATION_PLACE,
  lighthouse: LIGHTHOUSE_PLACE,
  harbour: HARBOUR_PLACE,
};

export const largeKinds = (): LargeKind[] => Object.keys(LARGE_PLACES) as LargeKind[];

export const isLarge = (kind: SiteKind | PlaceKind): kind is LargeKind => Object.hasOwn(LARGE_PLACES, kind);

export function largePlaceOf(kind: SiteKind | PlaceKind): LargePlace {
  assert(isLarge(kind), `A ${kind} is not a large place`);
  return LARGE_PLACES[kind];
}

export const isHeldBySoldiers = (kind: SiteKind | PlaceKind): boolean => isLarge(kind) && LARGE_PLACES[kind].heldBySoldiers === true;

/** Null for everything that is not a large place. */
export const lookOf = (kind: SiteKind | PlaceKind): LargeLook | null => (isLarge(kind) ? LARGE_PLACES[kind].look : null);

/** Random numbers of its own for each place. The first has those from when it was the only one, so that old seeds stay the same. */
export function largeRng(seed: number, stream: number, kind: LargeKind): Rng {
  const number = largeKinds().indexOf(kind);
  return deriveRng(seed, stream, ...(number === 0 ? [] : [number]));
}
