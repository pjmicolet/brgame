import { roomNumberAt } from './hospital.ts';
import { describePlace, type Room } from './places.ts';
import { nextInt } from './rng.ts';
import type { Action, Contestant, Door, DraftState, GameState } from './types.ts';
import { stepOf } from './walking.ts';

/** The doors of a large place, and which one to take. */

export const roomsAround = (state: GameState, { location }: Contestant): readonly Room[] =>
  location ? describePlace(state, location.place).rooms : [];

export const goThrough = (door: Door): Action => (door === 'outside' ? { type: 'leave' } : { type: 'go', room: door });

/** The door that someone is going through, or null if they are doing anything else. */
export function doorTaken(state: GameState, one: Contestant): Door | null {
  const action = one.activity?.action;
  switch (action?.type) {
    case 'go':
      return action.room;
    case 'leave':
      return 'outside';
    case 'flee':
    case 'slip-away':
      return action.room ?? null;
    case 'step': {
      const to = stepOf(state, one, action.way);
      if (to === null || to === 'outside') return to;
      const { building } = describePlace(state, one.location?.place as string);
      const room = building && roomNumberAt(building, to);
      return room === undefined || room === one.location?.room ? null : room;
    }
    default:
      return null;
  }
}

/** The next door on the shortest way out that does not go through `avoid`, or null if there is none. */
export function wayOut(state: GameState, me: Contestant, avoid: number | null): Door | null {
  const rooms = roomsAround(state, me);
  if (rooms[me.location?.room as number]?.canLeave) return 'outside';
  return nextDoor(state, me, avoid, (room) => rooms[room]?.canLeave ?? false);
}

/** The next door on the shortest way to such a room that does not go through `avoid`, or null if there is none. */
export function nextDoor(state: GameState, me: Contestant, avoid: number | null, isGoal: (room: number) => boolean): number | null {
  const rooms = roomsAround(state, me);
  const here = me.location?.room as number;
  const first = new Map<number, number>((rooms[here]?.doors ?? []).filter((door) => door !== avoid).map((door) => [door, door]));
  // Maps iterate over entries added during the loop, so this visits every room, nearest first.
  for (const [room, door] of first) {
    if (isGoal(room)) return door;
    for (const next of rooms[room]?.doors ?? []) {
      if (next !== avoid && next !== here && !first.has(next)) first.set(next, door);
    }
  }
  return null;
}

/** Some other door, if possible to a room that has more of them. Null if there is none. */
export function wayDeeper(draft: DraftState, me: Contestant, avoid: number | null): number | null {
  const rooms = roomsAround(draft, me);
  const doors = (rooms[me.location?.room as number]?.doors ?? []).filter((door) => door !== avoid);
  const onward = doors.filter((door) => (rooms[door]?.doors.length ?? 0) > 1);
  const best = onward.length > 0 ? onward : doors;
  return best.length > 0 ? (best[nextInt(draft.rng, best.length)] as number) : null;
}
