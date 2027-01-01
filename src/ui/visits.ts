import { spotKey, type PlaceId, type RoomKind, type Scene, type ThingKind, type WalkView } from '../sim/index.ts';

/**
 * What the player remembers of the places they have been in. It is built only from scenes they saw
 * and things they did, so nothing that happened out of their sight can show up in it.
 */
export type Visits = Readonly<Record<PlaceId, Visit>>;

export interface Visit {
  /** Things the player went through. */
  searched: readonly number[];
  /** Things that somebody else had been through when the player last looked. */
  disturbed: readonly number[];
  /** Rooms the player has stood in, by number. */
  rooms: Readonly<Record<number, SeenRoom>>;
  /** In a place that is walked through, the tile of each thing they have been near, as a `spotKey`. */
  spots?: Readonly<Record<number, string>>;
}

export interface SeenRoom {
  kind: RoomKind;
  doors: readonly number[];
  /** Things to search. Ways out are not among them. */
  things: readonly number[];
}

export const NO_VISITS: Visits = {};
const NEVER: Visit = { searched: [], disturbed: [], rooms: {} };

const WAYS_OUT: ReadonlySet<ThingKind> = new Set(['window', 'back-door']);
/** Windows and back doors are for leaving by. The sim never keeps anything in them. */
export const isWayOut = (kind: ThingKind): boolean => WAYS_OUT.has(kind);

export const visitTo = (visits: Visits, place: PlaceId): Visit => visits[place] ?? NEVER;

/**
 * Remember a room as it looks now, and the things the player just went through. `standing` is where its things
 * are, in a place that is walked through.
 */
export function rememberScene(visits: Visits, scene: Scene, searched: readonly number[], standing: WalkView['things'] = []): Visits {
  const before = visitTo(visits, scene.place);
  const here = scene.things.map(({ id }) => id);
  const opened = scene.things.filter(({ isOpened }) => isOpened).map(({ id }) => id);
  const elsewhere = (id: number) => !here.includes(id);
  // Open ground grows back, and then it is as if nobody had been there.
  const own = before.searched.filter((id) => elsewhere(id) || opened.includes(id));
  own.push(...searched.filter((id) => !own.includes(id)));
  const visit: Visit = {
    searched: own,
    disturbed: [
      ...before.disturbed.filter(elsewhere),
      ...opened.filter((id) => !own.includes(id)),
    ],
    rooms: {
      ...before.rooms,
      [scene.room]: {
        kind: scene.roomKind,
        doors: scene.doors,
        things: scene.things.filter(({ kind }) => !isWayOut(kind)).map(({ id }) => id),
      },
    },
  };
  if (standing.length > 0) visit.spots = { ...before.spots, ...Object.fromEntries(standing.map(({ id, at }) => [id, spotKey(at)])) };
  else if (before.spots) visit.spots = before.spots;
  return { ...visits, [scene.place]: visit };
}

/**
 * The tiles of the furniture that looks searched. In the room the player is in, whose things are `here`, that is
 * what has been opened. Anywhere else it is only what they remember, whatever has happened since.
 */
export function openedSpots({ searched, disturbed, spots = {} }: Visit, here: WalkView['things']): ReadonlySet<string> {
  const inSight = new Set(here.map(({ id }) => id));
  const remembered = [...searched, ...disturbed].flatMap((id) => (inSight.has(id) ? [] : (spots[id] ?? [])));
  return new Set([...remembered, ...here.flatMap(({ isOpened, at }) => (isOpened ? [spotKey(at)] : []))]);
}

/** What the state of a room tells the player about other people. */
export type Traces = 'none' | 'someone-was-here' | 'someone-came-back';

export function tracesIn(visits: Visits, scene: Scene): Traces {
  const { searched, disturbed, rooms } = visitTo(visits, scene.place);
  const isNew = scene.things.some(
    ({ id, isOpened }) => isOpened && !searched.includes(id) && !disturbed.includes(id),
  );
  if (!isNew) return 'none';
  return rooms[scene.room] ? 'someone-came-back' : 'someone-was-here';
}

/** Whether the player has been through everything in every room. */
export function isAllSearched({ rooms, searched }: Visit): boolean {
  return Object.values(rooms).every(
    ({ doors, things }) =>
      doors.every((room) => rooms[room] !== undefined) && things.every((id) => searched.includes(id)),
  );
}
