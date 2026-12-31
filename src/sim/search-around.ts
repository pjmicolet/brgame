import { actionCost } from './actions.ts';
import { required } from './assert.ts';
import { isStarving, newTirednessWarning } from './condition.ts';
import { unsearchedOutdoors } from './search.ts';
import type { Action, Contestant, GameEvent, GameState, SearchAroundView, StepResult, Ticks } from './types.ts';
import { wouldDieInZone } from './zones.ts';

type Inspect = Extract<Action, { type: 'inspect' }>;
type Accepted = Extract<StepResult, { ok: true }>;

const playerIn = (state: GameState): Contestant => required(state.contestants[state.playerId], 'There is no player');

/** What `search-around` would go through, or null where it is not possible. */
export function searchAroundView(state: GameState): SearchAroundView | null {
  const player = playerIn(state);
  const things = unsearchedOutdoors(state, player);
  if (things.length === 0 || state.encounter) return null;
  const most = isStarving(player, state.time) ? 1 : things.length;
  const longest: Ticks = most * actionCost(player, { type: 'search-around' });
  return { things, longest };
}

/** Search one thing after another by `take`, until something happens, the player is in need or the next would be deadly in a danger zone. */
export function searchAround(state: GameState, take: (state: GameState, action: Inspect) => StepResult): StepResult {
  let done: Accepted = { ok: true, state, events: [] };
  for (const thing of unsearchedOutdoors(state, playerIn(state))) {
    const action: Inspect = { type: 'inspect', thing };
    const isFirst = done.events.length === 0;
    if (!isFirst && wouldDieInZone(done.state, playerIn(done.state), action)) break;
    const next = take(done.state, action);
    if (!next.ok) return isFirst ? next : done;
    const needsCare = isInNeed(playerIn(done.state), playerIn(next.state), next.state.time);
    done = { ...next, events: [...done.events, ...next.events] };
    if (!next.events.every(isUneventful) || needsCare) break;
  }
  return done;
}

/** Hurt, starving or newly warned of tiredness, none of which has an event. */
const isInNeed = (was: Contestant, is: Contestant, time: Ticks): boolean =>
  is.health < was.health || isStarving(is, time) || newTirednessWarning(was, is) !== null;

const isUneventful = (event: GameEvent): boolean =>
  event.type === 'inspected' && event.found.length === 0 && event.discovered.length === 0 && !event.pickedClean;
