import { visibleScene, type Contestant, type Door, type GameState, type Scene } from '../sim/index.ts';
import { doorsAcross } from './placeLayout.ts';
import { roomName, theRoom } from './placeText.ts';
import { visitTo, type Visits } from './visits.ts';

/**
 * What to call the doors of a room, the same in lists, in what is told and in the picture. A room has a
 * name once the player has stood in it. Until then its door goes by where it comes among all
 * doors of the room, from left to right, which never changes.
 */

const ORDER = ['First', 'Second', 'Third', 'Fourth', 'Fifth', 'Sixth', 'Seventh'] as const;

/** Such as "Left door", for the door at `index` from the left out of so many, whatever wall they are on. */
export function placeInRow(index: number, count: number): string {
  if (count === 1) return 'Door';
  const words = count === 2 ? ['Left', 'Right'] : count === 3 ? ['Left', 'Middle', 'Right'] : ORDER;
  return `${words[index]} door`;
}

export const WAY_OUT = 'Way out';

/** One way out of a room. */
export interface Way {
  to: Door;
  name: string;
  /** Where it leads, for a sentence such as "She runs to the ward". */
  phrase: string;
  /** The door the player came in by. */
  isBack: boolean;
}

/** The room the player came from, if they are in a place large enough to run through. */
export const cameFrom = ({ contestants, playerId }: GameState): number | null =>
  (contestants[playerId] as Contestant).location?.cameFrom?.room ?? null;

/** Every door of a room, from left to right in the picture. */
export function nameDoors(scene: Scene, from: number | null, visits: Visits): (Way & { to: number })[] {
  const { rooms } = visitTo(visits, scene.place);
  const kinds = scene.doors.map((room) => rooms[room]?.kind);
  return doorsAcross(scene).map(({ room }, index, { length }) => {
    const isBack = room === from;
    const kind = rooms[room]?.kind;
    const spot = placeInRow(index, length);
    if (!kind || kind === 'outdoors') return { to: room, name: spot, phrase: `through the ${spot.toLowerCase()}`, isBack };
    const isShared = kinds.filter((other) => other === kind).length > 1;
    const which = isShared ? `, ${spot.toLowerCase()}` : '';
    const the = theRoom(kind);
    return {
      to: room,
      name: `${isBack ? `Back to ${the}` : roomName(kind)}${which}`,
      phrase: `${isBack ? 'back to' : 'to'} ${the}`,
      isBack,
    };
  });
}

/** Every way the player can run, the doors from left to right and then the way outside. */
export function waysFrom(state: GameState, visits: Visits): Way[] {
  const scene = visibleScene(state, state.playerId);
  if (!scene) return [];
  const outside: Way = { to: 'outside', name: WAY_OUT, phrase: 'outside', isBack: false };
  return [...nameDoors(scene, cameFrom(state), visits), ...(scene.canLeave ? [outside] : [])];
}
