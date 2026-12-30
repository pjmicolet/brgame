import { nearbyContestants } from '../contacts.ts';
import { nextDoor } from '../doors.ts';
import { wayToLeader } from '../getaway.ts';
import { companionsInSight, groupOf } from '../groups.ts';
import { isDangerous } from '../killers.ts';
import { visibleSites } from '../knowledge.ts';
import { describePlace, visibleScene, wayBack } from '../places.ts';
import type {
  Activity,
  Contestant,
  ContestantId,
  GameState,
  IslandMap,
  Position,
  Scene,
  Ticks,
  VisibleSite,
  Zones,
} from '../types.ts';
import { placeToWarn } from '../warnings.ts';

/** What can be seen of someone else: that they are there, and what they are doing. */
export interface Sighting {
  id: ContestantId;
  position: Position;
  activity: Activity | null;
  isDangerous: boolean;
}

/** People who travel together tell each other whether they have food. */
export interface Companion extends Sighting {
  hasFood: boolean;
  /** Decides for themselves whether to share. That is the player, who may never do so. */
  isPlayer: boolean;
  /** In a building, or searching a spot outdoors. */
  isInside: boolean;
}

/**
 * Everything an NPC may base a decision on. Decisions are given this instead of the game state, so
 * that they cannot use hidden sites or people out of sight. The map itself is known to all.
 */
export interface View {
  me: Contestant;
  time: Ticks;
  map: IslandMap;
  zones: Zones;
  sites: readonly VisibleSite[];
  nearby: readonly Sighting[];
  /** Those they travel with, as long as they are in sight, and whom of them they follow. */
  companions: readonly Companion[];
  leader: ContestantId | null;
  /** How to stay with the leader inside a large place. See `wayToLeader` in getaway.ts. */
  wayToLeader: ReturnType<typeof wayToLeader>;
  /** The next door on the way to the noise they heard, or null if they are there or heard none. */
  wayToNoise: number | null;
  /** The player leads, and has promised to look for the person they are seeking. */
  isHelped: boolean;
  /** The room or spot they are searching, if they are in one. */
  scene: Scene | null;
  /** Where they last saw the player, if they want to warn them of someone. */
  warnAt: Position | null;
  /** The rooms they came through, back to the entrance. See `wayBack` in places.ts. */
  wayBack: readonly number[];
}

const sightingOf = (state: GameState, me: Contestant, other: Contestant): Sighting => ({
  id: other.id,
  position: other.position,
  activity: other.activity,
  isDangerous: isDangerous(state, me, other),
});

function wayToNoise(state: GameState, me: Contestant): number | null {
  const noise = me.mind?.noise;
  if (!noise || me.location?.place !== noise.place || me.location.room === noise.room) return null;
  return nextDoor(state, me, null, (room) => room === noise.room);
}

export function viewOf(state: GameState, id: ContestantId): View {
  const me = state.contestants[id] as Contestant;
  return {
    me,
    time: state.time,
    map: state.map,
    zones: state.zones,
    sites: visibleSites(state, id),
    nearby: nearbyContestants(state, id).map((other) => sightingOf(state, me, other)),
    companions: companionsInSight(state, id).map((companion) => ({
      ...sightingOf(state, me, companion),
      hasFood: companion.items.some(({ kind }) => kind === 'food'),
      isPlayer: companion.mind === null,
      isInside: companion.location !== null,
    })),
    leader: groupOf(state, id)?.leader ?? null,
    wayToLeader: wayToLeader(state, id),
    wayToNoise: wayToNoise(state, me),
    isHelped: state.goals.some(({ asker, ending }) => asker === id && ending === null),
    scene: visibleScene(state, id),
    warnAt: placeToWarn(state, id),
    wayBack: me.location ? wayBack(describePlace(state, me.location.place), me.location.room) : [],
  };
}

export const isAsleep = ({ activity }: Sighting): boolean => activity?.action.type === 'sleep';
