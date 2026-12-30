import { encounterView, knownKillers, type ContestantEvent, type ContestantId, type GameState } from '../sim/index.ts';

/**
 * The killer who ambushed the player, in the encounter that an action was part of, if it was one: their encounter
 * began with the killer's attack. `ambusher` is what this was before the action, `before` the state that it was
 * taken in, and `events` are the player's own. One that the action ended still counts, because it has yet to be told.
 */
export function ambusherAfter(
  ambusher: ContestantId | null,
  before: GameState,
  after: GameState,
  events: readonly ContestantEvent[],
): ContestantId | null {
  const facing = encounterView(before)?.otherId;
  const carried = facing === undefined ? null : ambusher;
  const begun = events.filter((event) => event.type === 'encounter');
  const latest = begun.at(-1)?.otherId;
  // Whoever they were already dealing with did not come out of nowhere.
  if (latest === undefined || facing === latest) return carried;
  const isAttack =
    begun.find(({ otherId }) => otherId === latest)?.how === 'they-attacked' &&
    events.some((event) => event.type === 'fight-started' && event.otherId === latest && event.by === 'them');
  return isAttack && knownKillers(after).some(({ id }) => id === latest) ? latest : null;
}

/**
 * The same for a run that starts in the middle of a fight, as only a scenario can, where nothing has been told yet.
 * Nothing shows who began it, so any such fight with a killer counts as their ambush.
 */
export function ambusherAtStart(state: GameState): ContestantId | null {
  const view = encounterView(state);
  return view?.fight && view.isKiller ? view.otherId : null;
}

/** What is on screen of the encounter. */
export interface OnScreen {
  /** A page of it is up. */
  hasPage: boolean;
  /** It is still going on, or has pages still to come. */
  isUnfinished: boolean;
}

/**
 * Whether the ambush's music plays. It begins with the first page that shows the attack, and not before, and it
 * goes on between pages until all of the encounter has been told.
 */
export function isAmbushOn(wasOn: boolean, ambusher: ContestantId | null, { hasPage, isUnfinished }: OnScreen): boolean {
  return ambusher !== null && (hasPage || (wasOn && isUnfinished));
}
