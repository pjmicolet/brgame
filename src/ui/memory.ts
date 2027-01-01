import {
  actionCost,
  encounterView,
  visibleScene,
  walkView,
  visibleSites,
  type Action,
  type Contestant,
  type ContestantEvent,
  type ContestantId,
  type GameEvent,
  type GameState,
  type Grave,
  type PlaceKind,
  type Position,
  type Scene,
  type SiteKind,
  type Ticks,
  type WalkView,
  type VisibleSite,
} from '../sim/index.ts';
import { ambusherAfter, ambusherAtStart } from './ambush.ts';
import { cameFrom } from './doors.ts';
import { NO_GRAVES, readGrave, rememberGraves } from './graves.ts';
import { playerEvents } from './messages.ts';
import { NO_NOTES, noteAt, putNote, removeNote, type MapNotes, type SeenNote } from './notes.ts';
import { followRun, type OnTheRun } from './onTheRun.ts';
import { lookAround } from './seen.ts';
import { isAllSearched, NO_VISITS, rememberScene, visitTo, type Visits } from './visits.ts';
import { perLargeKind } from './largeWords.ts';

/** What the player remembers, for the map and for finding their way around inside. */
export interface Memory {
  notes: MapNotes;
  visits: Visits;
  /** Set while they are running from someone in a large place. */
  run: OnTheRun | null;
  /** Tiles of a large place that the player has seen. */
  seen: ReadonlySet<string>;
  graves: readonly Grave[];
  /** Set while something more urgent keeps them from reading the stone they stand on. */
  isGraveUnread: boolean;
  /** The killer who ambushed them, in the encounter that the latest action was part of. */
  ambusher: ContestantId | null;
}
export const NO_MEMORY: Memory = { notes: NO_NOTES, visits: NO_VISITS, run: null, seen: new Set(), graves: NO_GRAVES, isGraveUnread: false, ambusher: null };

/** Where the player was when something happened, and what they can see afterwards. */
export interface Moment {
  place: Position;
  time: Ticks;
  /** From the sim's `visibleSites`, which leaves out what is inside. */
  sites: readonly VisibleSite[];
  /** From the sim's `visibleScene`. Null out on the map. */
  scene: Scene | null;
  /** Where the things of the room are, from the sim's `walkView`, in a place that is walked through. */
  standing?: WalkView['things'] | undefined;
}

/**
 * Add what the player just saw to what they remember. This is the only way automatic notes change.
 * It is given the player's own events and view and never the game state, so a note cannot show
 * anything that happened out of their sight.
 */
export function remember(
  { notes, visits, run, seen, ...graves }: Memory,
  events: readonly ContestantEvent[],
  moment: Moment,
): Memory {
  const { scene, sites, time } = moment;
  if (scene) visits = rememberScene(visits, scene, events.flatMap((event) => (event.type === 'inspected' ? [event.thing] : [])), moment.standing);
  for (const event of events) {
    if (event.type === 'entered' || event.type === 'changed-room') notes = noteVisit(notes, visits, moment);
    if (event.type === 'told-seen' && event.seen.kind === 'hidden-place') {
      const { site: told } = event.seen;
      for (const site of sites) if (site.id === told) notes = noteDiscovery(notes, site, time);
    }
    if (event.type !== 'inspected' && event.type !== 'scanned') continue;
    for (const site of sites) {
      if (event.discovered.includes(site.id)) notes = noteDiscovery(notes, site, time);
    }
    if (event.type === 'inspected') notes = noteSearch(notes, visits, event, moment);
  }
  return { ...graves, notes, visits, run, seen };
}

/** Add everything that came of one of the player's actions, taken in the state `before`. */
export function rememberAction(
  memory: Memory,
  before: GameState,
  action: Action,
  { state, events }: { state: GameState; events: readonly GameEvent[] },
): Memory {
  const { playerId } = state;
  const player = before.contestants[playerId] as Contestant;
  const own = playerEvents(state, events);
  const run = followRun(memory.run, action, before, state, own);
  const graves = rememberGraves(memory.graves, state);
  const { isUnread: isGraveUnread } = readGrave(before, state, memory.isGraveUnread);
  const ambusher = ambusherAfter(memory.ambusher, before, state, own);
  return remember({ ...memory, run, seen: lookAround(memory.seen, state), graves, isGraveUnread, ambusher }, own, {
    place: player.position,
    // Anything after the action itself, such as a collapse, comes later than what was seen.
    time: before.time + timeSpent(player, action, own),
    sites: visibleSites(state, playerId),
    scene: visibleScene(state, playerId),
    standing: walkView(state)?.things,
  });
}

/** A search of a whole spot takes as long as each thing that was got through. */
function timeSpent(player: Contestant, action: Action, own: readonly ContestantEvent[]): Ticks {
  const things = action.type === 'search-around' ? own.filter(({ type }) => type === 'inspected').length : 1;
  return things * actionCost(player, action);
}

/**
 * What the player knows in a run that starts in the middle of things: the room they are in, if any. Someone who
 * has only just come from another one is on the run, and knows that room as well.
 */
export function rememberStart(state: GameState): Memory {
  const { playerId, time } = state;
  const scene = visibleScene(state, playerId);
  const graves = rememberGraves(NO_GRAVES, state);
  const ambusher = ambusherAtStart(state);
  if (!scene) return { ...NO_MEMORY, graves, ambusher };
  const { position: place } = state.contestants[playerId] as Contestant;
  const from = cameFrom(state);
  const past = from === null ? null : roomOf(state, from);
  const before = past?.scene ? rememberScene(NO_VISITS, past.scene, [], past.standing) : NO_VISITS;
  const visits = rememberScene(before, scene, [], walkView(state)?.things);
  const run = past && encounterView(state) === null ? { hasReached: true, isHeard: false, from: [] } : null;
  const notes = noteVisit(NO_NOTES, visits, { place, time, sites: [], scene });
  return { ...NO_MEMORY, visits, notes, run, seen: lookAround(NO_MEMORY.seen, state), graves, ambusher };
}

/** What the player saw in another room of the place they are in. */
function roomOf(state: GameState, room: number): Pick<Moment, 'scene' | 'standing'> {
  const { playerId } = state;
  const contestants = state.contestants.map((one) => (one.id === playerId && one.location ? { ...one, location: { ...one.location, room } } : one));
  const there = { ...state, contestants };
  return { scene: visibleScene(there, playerId), standing: walkView(there)?.things };
}

/** What each sort of place is on the map. Anywhere else is open ground. */
const SITES: Readonly<Partial<Record<PlaceKind, SiteKind>>> = {
  house: 'lot',
  shop: 'lot',
  clinic: 'lot',
  workshop: 'lot',
  farmhouse: 'lot',
  ...perLargeKind((kind) => kind),
  cache: 'cache',
  'food-source': 'food',
};

function noteDiscovery(notes: MapNotes, { kind, position }: VisibleSite, time: Ticks): MapNotes {
  return putNote(notes, {
    source: 'automatic',
    place: position,
    kind,
    inside: null,
    taken: noteAt(notes, position, 'automatic')?.taken ?? [],
    searched: 'nothing',
    seenAt: time,
  });
}

/** Coming into a place shows what sort it is, and coming into a new room, that there is more. */
function noteVisit(notes: MapNotes, visits: Visits, { place, time, scene }: Moment): MapNotes {
  const kind = scene && SITES[scene.placeKind];
  if (!kind) return notes;
  const before = noteAt(notes, place, 'automatic');
  return putNote(notes, {
    source: 'automatic',
    place,
    kind,
    inside: scene.placeKind,
    taken: before?.taken ?? [],
    searched: progressOf(visits, scene),
    seenAt: time,
  });
}

function noteSearch(
  notes: MapNotes,
  visits: Visits,
  { found, pickedClean }: Extract<ContestantEvent, { type: 'inspected' }>,
  moment: Moment,
): MapNotes {
  const { place, time, scene } = moment;
  if (scene && SITES[scene.placeKind]) {
    const visited = noteVisit(notes, visits, moment);
    const note = noteAt(visited, place, 'automatic');
    if (!note || found.length === 0) return visited;
    return putNote(visited, { ...note, taken: [...note.taken, ...found.map(({ type }) => type)] });
  }
  // Ordinary ground is only worth a note while it is known to have nothing left.
  if (!pickedClean) return removeNote(notes, place, 'automatic');
  return putNote(notes, {
    source: 'automatic',
    place,
    kind: 'ground',
    inside: null,
    taken: [],
    searched: 'picked-clean',
    seenAt: time,
  });
}

function progressOf(visits: Visits, { place }: Scene): SeenNote['searched'] {
  const visit = visitTo(visits, place);
  if (visit.searched.length === 0) return 'nothing';
  return isAllSearched(visit) ? 'everything' : 'some';
}
