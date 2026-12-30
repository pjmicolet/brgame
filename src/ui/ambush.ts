import type { ContestantEvent, ContestantId, GameState } from '../sim/index.ts';

const isKiller = (state: GameState, id: ContestantId): boolean => state.contestants[id]?.isKiller === true;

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
  const carried = before.encounter ? ambusher : null;
  const begun = events.filter((event) => event.type === 'encounter');
  const latest = begun.at(-1)?.otherId;
  // Whoever they were already dealing with did not come out of nowhere.
  if (latest === undefined || before.encounter?.other === latest) return carried;
  const isAttack =
    begun.find(({ otherId }) => otherId === latest)?.how === 'they-attacked' &&
    events.some((event) => event.type === 'fight-started' && event.otherId === latest && event.by === 'them');
  return isAttack && isKiller(after, latest) ? latest : null;
}

/** The same for a run that starts in the middle of a fight, as a scenario can, where nothing has been told yet. */
export function ambusherAtStart(state: GameState): ContestantId | null {
  const { encounter } = state;
  if (!encounter?.fight || encounter.fight.between[0] !== encounter.other) return null;
  return isKiller(state, encounter.other) ? encounter.other : null;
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
