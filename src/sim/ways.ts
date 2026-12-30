import { required } from './assert.ts';
import { spotKey, type Building } from './building.ts';
import { DIRECTIONS } from './directions.ts';
import { roomNumberAt } from './hospital.ts';
import { describePlace } from './places.ts';
import type { Action, GameState, GridStance } from './types.ts';
import { lockedDoorAhead, stepTo, thingAhead } from './walking.ts';

/** Finding the way for a player whom nobody steers, in scenarios, figures and tests. */

type RoomAction = Extract<Action, { type: 'go' | 'leave' | 'inspect' | 'open-door' }>;

export const isRoomAction = (action: Action): action is RoomAction => ['go', 'leave', 'inspect', 'open-door'].includes(action.type);

/** The turns and steps that do for the player in a large place what one action does for an NPC. */
export function walkFor(state: GameState, action: RoomAction): Action[] {
  const location = state.contestants[state.playerId]?.location;
  const start = required(location?.stance, 'The player is not in a large place');
  const place = describePlace(state, location?.place ?? '');
  const building = required(place.building, `Place ${place.id} has no tiles`);
  switch (action.type) {
    case 'go':
      return wayTo(building, start, (stance) => roomNumberAt(building, stance) === action.room);
    case 'leave':
      return [...wayTo(building, start, (stance) => stepTo(building, stance, 'forward') === 'outside'), FORWARD];
    case 'inspect':
      return [...wayTo(building, start, (stance) => thingAhead(place, stance) === action.thing), action];
    case 'open-door':
      return [...wayTo(building, start, (stance) => lockedDoorAhead(place, stance) === action.room), action];
  }
}

const FORWARD: Action = { type: 'step', way: 'forward' };

function wayTo(building: Building, start: GridStance, isThere: (stance: GridStance) => boolean): Action[] {
  const seen = new Set([spotKey(start)]);
  const queue: { stance: GridStance; way: Action[] }[] = [{ stance: start, way: [] }];
  for (const { stance, way } of queue) {
    for (const facing of [stance.facing, ...DIRECTIONS]) {
      const turned = facing === stance.facing ? way : [...way, { type: 'turn', facing } as const];
      if (isThere({ ...stance, facing })) return turned;
      const to = stepTo(building, { ...stance, facing }, 'forward');
      if (to === null || to === 'outside' || seen.has(spotKey(to))) continue;
      seen.add(spotKey(to));
      queue.push({ stance: to, way: [...turned, FORWARD] });
    }
  }
  throw new Error(`There is no way from ${spotKey(start)}`);
}
