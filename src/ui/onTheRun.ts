import {
  encounterView,
  isAlive,
  visibleScene,
  type Action,
  type Contestant,
  type ContestantEvent,
  type GameState,
} from '../sim/index.ts';
import { companionsNow } from './companionText.ts';
import { theRoom } from './placeText.ts';

/**
 * The player running from room to room in a large place. All of it follows from what they did and heard
 * themselves. Whether anyone is after them is in the state, but must never be told: not by other words,
 * and not by leaving something out.
 */
export interface OnTheRun {
  /** They heard footsteps on the way into this room. */
  isHeard: boolean;
  /** Everyone they ran from. */
  from: readonly number[];
}

const playerIn = (state: GameState): Contestant => state.contestants[state.playerId] as Contestant;

/** Whether an action is to get away from someone by a door to another room. */
export const isThroughDoor = (action: Action): boolean =>
  (action.type === 'flee' || action.type === 'slip-away') && typeof action.room === 'number';

/** Whoever the player has to do with, everyone on the other side of a fight included. */
export function facing(state: GameState): number[] {
  const view = encounterView(state);
  if (!view) return [];
  const foes = view.fight?.people.filter(({ side }) => side === 'theirs').map(({ id }) => id) ?? [];
  return [...new Set([view.otherId, ...foes])];
}

/** Whether the player is still on the run after an action. It is over once they get out, or stop for anything that takes time. */
export function followRun(
  run: OnTheRun | null,
  action: Action,
  before: GameState,
  after: GameState,
  own: readonly ContestantEvent[],
): OnTheRun | null {
  const me = playerIn(after);
  if (!isAlive(me) || me.location === null) return null;
  const now = encounterView(after);
  if (now?.stage === 'fight' || now?.stage === 'spoils' || now?.stage === 'chase') return null;
  const isHeard = own.some(({ type }) => type === 'heard-footsteps');
  const hasMoved = own.some(({ type }) => type === 'changed-room');
  if (action.type === 'flee' && isThroughDoor(action) && hasMoved) {
    return { isHeard, from: facing(before) };
  }
  if (!run) return null;
  if (action.type === 'go' && hasMoved) return { ...run, isHeard };
  return after.time === before.time ? run : null;
}

/** Where the player is, such as "the ward". */
export function hereIn(state: GameState): string {
  const kind = visibleScene(state, state.playerId)?.roomKind;
  return !kind || kind === 'outdoors' ? 'the open' : theRoom(kind);
}

const FOOTSTEPS = 'Footsteps behind you!';
const NO_FOOTSTEPS = 'You hear no footsteps.';
/** Always said, as the player must know it before they stop, and must not learn anything from it. */
const HURRY = 'Stopping costs time.';

/** What the player sees and hears as they run into a room. */
export const describeRun = (state: GameState, isHeard: boolean): string =>
  `You reach ${hereIn(state)}. ${isHeard ? FOOTSTEPS : NO_FOOTSTEPS}`;
export const describeRunning = (state: GameState, isHeard: boolean): string => `${describeRun(state, isHeard)} ${HURRY}`;

/** Which companions came along into another room, as far as the player can see. Those who keep up are only worth a word on the run. */
export function describeCompany(before: GameState, after: GameState, isRunning: boolean): string {
  const was = new Map(companionsNow(before).map((one) => [one.id, one.condition !== null]));
  const now = companionsNow(after);
  const nameOf = ({ id, name }: (typeof now)[number]) =>
    name?.given ?? (now.length === 1 ? 'Your companion' : `No. ${now.findIndex((one) => one.id === id) + 2}`);
  const isHere = (one: (typeof now)[number]) => one.condition !== null;
  const known = now.filter(({ id }) => was.has(id));
  const behind = known.filter((one) => !isHere(one) && was.get(one.id));
  const back = known.filter((one) => isHere(one) && !was.get(one.id));
  const along = isRunning && behind.length === 0 && back.length === 0 ? known.filter((one) => isHere(one) && was.get(one.id)) : [];
  const tell = (who: typeof now, one: string, both: string) =>
    who.length === 0 ? [] : [who.length > 1 ? both : `${nameOf(who[0] as (typeof now)[number])} ${one}`];
  return [
    ...tell(behind, 'falls behind.', 'Both fall behind.'),
    ...tell(back, 'catches up.', 'Both catch up.'),
    ...tell(along, 'keeps up.', 'Both keep up.'),
  ].join(' ');
}
