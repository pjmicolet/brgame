import { perception } from './condition.ts';
import { CONFIG } from './config.ts';
import { distance, terrainAt } from './map.ts';
import { buildingOf } from './places.ts';
import { nextInt } from './rng.ts';
import type { Action, Contestant, DraftState, GameState } from './types.ts';

/** Who can see whom, and whether they do. */

export const isClose = (a: Contestant, b: Contestant): boolean =>
  distance(a.position, b.position) <= CONFIG.contact.distance;

/** Walls between them: only people in the same room of a building can see each other. */
export function isWalledOff(state: GameState, a: Contestant, b: Contestant): boolean {
  const [placeA, placeB] = [buildingOf(state, a), buildingOf(state, b)];
  if (placeA === null && placeB === null) return false;
  return placeA !== placeB || a.location?.room !== b.location?.room;
}

/** Close enough to deal with each other, with nothing in between. */
export const canSee = (state: GameState, a: Contestant, b: Contestant): boolean =>
  isClose(a, b) && !isWalledOff(state, a, b);

export type Showing = keyof typeof CONFIG.contact.conspicuousPercent;

/** What someone who has not just moved looks like to others. */
const SHOWS: Partial<Record<Action['type'], Showing>> = {
  move: 'walking',
  enter: 'searching',
  inspect: 'searching',
  go: 'searching',
  leave: 'searching',
  scan: 'resting',
  rest: 'resting',
  eat: 'resting',
  sleep: 'sleeping',
  watch: 'watching',
  hide: 'hiding',
  'slip-away': 'slippingAway',
  flee: 'walking',
};

export const showing = ({ activity }: Contestant): Showing =>
  (activity && SHOWS[activity.action.type]) ?? 'resting';

export function notices(draft: DraftState, observer: Contestant, other: Contestant, seen: Showing): boolean {
  if (observer.activity?.action.type === 'sleep') return false;
  const { noticePercent, mostPercent, conspicuousPercent, openPercent } = CONFIG.contact;
  const terrain = terrainAt(draft.map, other.position);
  const open = buildingOf(draft, other) !== null ? openPercent.room : openPercent[terrain];
  const odds =
    (noticePercent * perception(observer, draft.time) * conspicuousPercent[seen] * open) / 1_000_000;
  return nextInt(draft.rng, 10_000) < 100 * Math.min(mostPercent, odds);
}
