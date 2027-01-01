import { required } from './assert.ts';
import { beside, spotKey, type Building } from './building.ts';
import { turned } from './directions.ts';
import { signsFor } from './large-loot.ts';
import { largePlaceOf } from './large-places.ts';
import { describePlace, hasSearched, isOpened, traceOf, wayBack, type Place } from './places.ts';
import type { Contestant, Direction, GameState, GridSpot, GridStance, Location, StepWay, WalkView } from './types.ts';

/** The player on the tiles of a large place. */

const QUARTERS: Readonly<Record<StepWay, number>> = { forward: 0, right: 1, back: 2, left: 3 };

export const isStepWay = (way: unknown): way is StepWay => typeof way === 'string' && Object.hasOwn(QUARTERS, way);

/** Whether someone walks from tile to tile, rather than from room to room. */
export const isOnGrid = ({ location }: Contestant): boolean => location?.stance !== undefined;

/** Where a step leads, or null if there is something in the way. */
export function stepTo(building: Building, stance: GridStance, way: StepWay): GridStance | 'outside' | null {
  const side = turned(stance.facing, QUARTERS[way]);
  const edge = building.edgeAt(stance, side);
  if (edge === 'wall') return null;
  const isSteep = edge !== 'none' && (edge.kind === 'stairs' || edge.kind === 'outside');
  // Nobody goes down stairs backwards, or out of the building without looking.
  if (isSteep && way !== 'forward') return null;
  if (edge !== 'none' && edge.kind === 'outside') return 'outside';
  const step = building.stepFrom(stance, side);
  if (!step || building.furnitureAt(step.to)) return null;
  return edge !== 'none' && edge.to ? edge.to : { ...step.to, facing: stance.facing };
}

/** The same for a contestant, or null if they are nowhere to take steps. */
export function stepOf(state: GameState, { location }: Contestant, way: StepWay): GridStance | 'outside' | null {
  if (!location?.stance) return null;
  return stepTo(buildingIn(describePlace(state, location.place)), location.stance, way);
}

/** Id of the thing right in front of someone, or null. */
export function thingAhead({ building, things }: Place, stance: GridStance): number | null {
  const ahead = building?.stepFrom(stance, stance.facing);
  if (!ahead) return null;
  const id = things.findIndex(({ at }) => at && spotKey(at) === spotKey(ahead.to));
  return id < 0 ? null : id;
}

/** The room behind the locked door right in front of someone, or null. */
export function lockedDoorAhead({ building }: Place, stance: GridStance): number | null {
  const edge = building?.edgeAt(stance, stance.facing);
  if (!building || typeof edge !== 'object' || !building.locked.includes(edge)) return null;
  return building.roomNumberAt(beside(stance, stance.facing));
}

const buildingIn = ({ id, building }: Place): Building => required(building, `Place ${id} has no tiles`);

/** Where the player stands on coming into a room from another. */
export function justInside(place: Place, room: number, from: number | null): GridStance {
  const building = buildingIn(place);
  if (room === 0 && from === null) return building.plan.start;
  const entries = building.plan.links.flatMap((link) => {
    const there = building.stepFrom(link, link.side);
    if (!there) return [];
    const isTwoSided = link.kind !== 'stairs';
    return [
      entryBy(building, link, link.side),
      ...(isTwoSided ? [entryBy(building, there.to, turned(link.side, 2))] : []),
    ];
  });
  const into = entries.filter((entry) => entry.room === room && entry.from !== room);
  const entry = into.find((one) => one.from === from) ?? into[0];
  return required(entry, `There is no way into room ${room}`).stance;
}

function entryBy(building: Building, spot: GridSpot, side: Direction): { from: number; room: number; stance: GridStance } {
  const step = required(building.stepFrom(spot, side), `There is no way ${side} from ${spotKey(spot)}`);
  const stance = step.link?.to ?? { ...step.to, facing: side };
  return { from: building.roomNumberAt(spot), room: building.roomNumberAt(step.to), stance };
}

/** The player's location in a room of a large place, just inside the door on the side of the entrance. */
export function playerInRoom(state: GameState, place: Place, room: number): Location {
  const stance = justInside(place, room, wayBack(place, room)[0] ?? null);
  return { place: place.id, room, stance, signs: signsFor(state, state.playerId, place) };
}

/** What the player can see of the tiles around them, or null if they are not in a large place. */
export function walkView(state: GameState): WalkView | null {
  const location = state.contestants[state.playerId]?.location;
  if (!location?.stance) return null;
  const place = describePlace(state, location.place);
  const { plan } = buildingIn(place);
  const trace = traceOf(state, place.id);
  const { stance, room } = location;
  const things = place.things.flatMap(({ kind, at, room: itsRoom }, id) =>
    itsRoom === room && at
      ? [{ id, kind, at, isOpened: isOpened(trace, id), isSearched: hasSearched(trace, state.playerId, id) }]
      : [],
  );
  return {
    look: largePlaceOf(place.kind).look,
    floorPlan: plan,
    stance,
    facedThing: thingAhead(place, stance),
    isFacingExit: stepTo(buildingIn(place), stance, 'forward') === 'outside',
    lockedDoors: buildingIn(place).locked,
    exits: plan.links.filter(({ kind }) => kind === 'outside'),
    things,
    signs: required(location.signs, `The player saw no signs in ${place.id}`),
  };
}
