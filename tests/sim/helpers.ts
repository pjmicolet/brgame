import {
  createGame,
  step,
  type Action,
  type Contestant,
  type Experience,
  type GameEvent,
  type GameState,
  type Item,
  type Past,
  type StepResult,
} from '../../src/sim/index.ts';
import { isLarge } from '../../src/sim/large-places.ts';
import { lockedRooms } from '../../src/sim/locks.ts';
import { isRoomAction, walkFor } from '../../src/sim/ways.ts';

/** Freeze a state all the way down, so any attempt to mutate it throws. */
export function deepFreeze<T>(value: T): T {
  if (typeof value === 'object' && value !== null && !Object.isFrozen(value)) {
    Object.freeze(value);
    Object.values(value).forEach(deepFreeze);
  }
  return value;
}

export function roundTrip<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

/** A game with nobody but the player, who can act from the start. */
export const soloGame = (seed: number): GameState => createGame(seed, { contestants: 1 });

/** With every room of the large places open, for tests that have nothing to do with locks. */
export const unlocked = <State extends GameState>(state: State): State => ({
  ...state,
  openedDoors: state.sites
    .filter(({ kind }) => isLarge(kind))
    .flatMap((site) => lockedRooms({}, site).map((room) => ({ site: site.id, room }))),
});

/** Copy a state with one contestant changed. */
export function patchContestant(
  state: GameState,
  id: number,
  patch: Partial<Contestant>,
): GameState {
  return {
    ...state,
    contestants: state.contestants.map((c) => (c.id === id ? { ...c, ...patch } : c)),
  };
}

/** Food for longer than a run lasts, for tests where hunger is beside the point. */
export const WELL_FED = { nourishedUntil: 8 * 24 * 3600 } as const;

export const FOOD: Item = { kind: 'food', type: 'bread', owner: null };
export const WEAPON: Item = { kind: 'weapon', type: 'bat', owner: null };

/** The history without what changed people, for tests of something else. */
export const withoutModifiers = ({ history }: Pick<GameState, 'history'>): GameState['history'] =>
  history.filter(({ type }) => type !== 'gained-modifier' && type !== 'lost-modifier');

/** The state after a step that is expected to succeed. */
export function accept(result: StepResult): GameState {
  if (!result.ok) throw new Error(`Rejected: ${result.reason}`);
  return result.state;
}

export function playerOf(state: GameState): Contestant {
  const player = state.contestants[state.playerId];
  if (!player) throw new Error('No player');
  return player;
}

/** For minds in tests where it makes no difference. */
export const NO_PAST: Past = { job: 'baker', home: 'lives here', reason: 'wants to', belief: 'does' };

/** Something that someone went through, or that `who` did to them. */
export const lived = (kind: Experience['kind'], time: number, who: Experience['who'] = null): Experience =>
  ({ kind, who, to: null, time, how: 'suffered', gave: null, impact: 0 });

/**
 * Do something as the player, on foot where they are in a large place: going to a room, leaving and
 * searching then take turns and steps, until someone or something gets in the way.
 */
export function perform(start: GameState, action: Action): { state: GameState; events: GameEvent[] } {
  const isOnFoot = playerOf(start).location?.stance !== undefined;
  const isFlight = action.type === 'flee' || action.type === 'slip-away';
  if (isOnFoot && isFlight && action.room !== undefined) {
    const fled = perform(start, { type: action.type });
    if (fled.state.encounter || fled.state.outcome) return fled;
    const onward = perform(fled.state, action.room === 'outside' ? { type: 'leave' } : { type: 'go', room: action.room });
    return { state: onward.state, events: [...fled.events, ...onward.events] };
  }
  const actions = isOnFoot && isRoomAction(action) && !start.encounter ? walkFor(start, action) : [action];
  let state = start;
  const events: GameEvent[] = [];
  for (const one of actions) {
    const result = step(state, one);
    if (!result.ok) throw new Error(`${JSON.stringify(one)}: ${result.reason}`);
    state = result.state;
    events.push(...result.events);
    if (state.encounter || state.outcome || events.some(({ type }) => type === 'collapsed')) break;
  }
  return { state, events };
}
