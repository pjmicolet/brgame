import { THINGS } from './furniture.ts';
import type { Spot, ThingKind } from './types.ts';

/** Where things stand in a room as it is seen on coming in. */

export function spotsOn(surface: Spot['surface']): Spot[] {
  const spots = (['left', 'middle', 'right'] as const).flatMap((side) =>
    (['near', 'far'] as const).map((depth): Spot => ({ side, depth, surface })),
  );
  // There is no wall between the viewer and the room.
  return spots.filter(({ side, depth }) => surface === 'floor' || side !== 'middle' || depth === 'far');
}

/** Give each thing a spot of its own, taking them from the end of `wall` and `floor`. */
export function takeSpots(kinds: readonly ThingKind[], wall: Spot[], floor: Spot[]): Spot[] {
  return kinds.map((kind) => {
    // A crowded wall overflows onto the floor, and the other way round.
    const [first, second] = THINGS[kind].isOnWall ? [wall, floor] : [floor, wall];
    return (first.pop() ?? second.pop()) as Spot;
  });
}
