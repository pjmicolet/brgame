import { perception } from './condition.ts';
import { CONFIG } from './config.ts';
import { distance, terrainAt } from './map.ts';
import { buildingOf } from './places.ts';
import { areCompanions } from './groups.ts';
import { couldBe } from './player-goals.ts';
import { isAfter } from './revenge/grudge.ts';
import { nextInt } from './rng.ts';
import type { Action, Contestant, DraftState, GameState } from './types.ts';
import { wantsToWarn } from './warnings.ts';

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
  'open-door': 'searching',
  go: 'searching',
  step: 'walking',
  leave: 'searching',
  scan: 'resting',
  rest: 'resting',
  eat: 'resting',
  'use-medicine': 'resting',
  'load-gun': 'resting',
  sleep: 'sleeping',
  watch: 'watching',
  'watch-soldiers': 'watching',
  'leave-by-boat': 'searching',
  hide: 'hiding',
  'slip-away': 'slippingAway',
  'sneak-past': 'sneakingPast',
  flee: 'walking',
  chase: 'walking',
};

export const showing = ({ activity }: Contestant): Showing =>
  (activity && SHOWS[activity.action.type]) ?? 'resting';

/** The player, and whoever they help and travel with, keep an eye out for the person they look for. So does anyone out for revenge, or with a warning for the player. */
function lookoutPercent(state: GameState, { id, mind }: Contestant, other: Contestant): number {
  if (mind && isAfter(mind, other.id)) return CONFIG.goals.lookoutPercent;
  if (mind && other.id === state.playerId && wantsToWarn(state, id)) return CONFIG.goals.lookoutPercent;
  const isLookedFor = state.goals.some(
    (goal) =>
      goal.ending === null &&
      (id === state.playerId
        ? couldBe(state, goal, other.id)
        : id === goal.asker && goal.target === other.id && areCompanions(state, id, state.playerId)),
  );
  return isLookedFor ? CONFIG.goals.lookoutPercent : 100;
}

/** `openness` is for where what they are doing is easier or harder to see than usual. See `contact.openPercent`. */
export function notices(draft: DraftState, observer: Contestant, other: Contestant, seen: Showing, openness?: number): boolean {
  if (observer.activity?.action.type === 'sleep') return false;
  const { noticePercent, mostPercent, conspicuousPercent, openPercent } = CONFIG.contact;
  const terrain = terrainAt(draft.map, other.position);
  const open = openness ?? (buildingOf(draft, other) !== null ? openPercent.room : openPercent[terrain]);
  const odds =
    (noticePercent * perception(observer, draft.time) * conspicuousPercent[seen] * open * lookoutPercent(draft, observer, other)) / 100_000_000;
  return nextInt(draft.rng, 10_000) < 100 * Math.min(mostPercent, odds);
}
