import { required } from './assert.ts';
import { isBesidePlayer } from './companion-reach.ts';
import { CONFIG } from './config.ts';
import { isAsleep } from './factors.ts';
import { companionsOf } from './groups.ts';
import { isAtQuay } from './soldiers.ts';
import type { Action, BoatCompanion, BoatView, Contestant, EscapeItemType, GameState, RejectionReason } from './types.ts';

/** Whether the player can leave by the boat at the quay, and with whom. */

export type LeaveByBoat = Extract<Action, { type: 'leave-by-boat' }>;

const { seats } = CONFIG.harbour.boat;

const has = ({ items }: Contestant, wanted: EscapeItemType): boolean => items.some(({ type }) => type === wanted);

/** The list may come from anywhere. */
export function checkBoat(state: GameState, contestant: Contestant, { with: chosen }: LeaveByBoat): RejectionReason | null {
  const isList = Array.isArray(chosen) && chosen.every(Number.isInteger) && new Set(chosen).size === chosen.length;
  if (contestant.id !== state.playerId || !isList) return 'invalid-action';
  if (!isAtQuay(state)) return 'not-at-quay';
  if (!has(contestant, 'boat-fuel')) return 'no-fuel';
  if (!has(contestant, 'boat-battery')) return 'no-battery';
  if (chosen.length + 1 > seats) return 'boat-full';
  const willing = boatCompanions(state).filter(({ canCome }) => canCome).map(({ id }) => id);
  return chosen.every((id) => willing.includes(id)) ? null : 'cannot-come';
}

/** Null if the player is not at the quay. */
export function boatView(state: GameState): BoatView | null {
  if (!isAtQuay(state)) return null;
  const player = required(state.contestants[state.playerId], 'There is no player');
  return {
    hasFuel: has(player, 'boat-fuel'),
    hasBattery: has(player, 'boat-battery'),
    seats,
    isFatal: player.collar === 'live',
    companions: boatCompanions(state),
  };
}

const boatCompanions = (state: GameState): BoatCompanion[] =>
  companionsOf(state, state.playerId).map((one) => {
    const whyNot = whyLeftBehind(state, one);
    return whyNot ? { id: one.id, canCome: false, whyNot } : { id: one.id, canCome: true };
  });

function whyLeftBehind(state: GameState, one: Contestant): 'far' | 'asleep' | 'live-collar' | null {
  if (!isBesidePlayer(state, one.id)) return 'far';
  if (isAsleep(one)) return 'asleep';
  return one.collar === 'live' ? 'live-collar' : null;
}
