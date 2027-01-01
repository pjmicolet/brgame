import { companionsView, visibleScene, type Appearance, type ContestantId, type Direction, type GameState, type Position } from '../sim/index.ts';
import { DIRECTIONS, nextTile } from './directions.ts';

/** Which companions are in the picture with the player. */

export interface PartyMember extends Appearance {
  id: ContestantId;
  isAsleep: boolean;
  /** Where the player is, so drawn with them. The others in sight are drawn where they are. */
  isBeside: boolean;
  position: Position;
  /** The way they last walked. Null if not seen walking, or asleep. */
  heading: Direction | null;
  /** Whether they walked to the next tile just now, along with the latest state. */
  hasStepped: boolean;
}

/** The party as it was in one state, and where the player was. */
export interface Snapshot {
  members: readonly PartyMember[];
  player: Position;
}

type Contestant = GameState['contestants'][number];

/** The room of a building someone is in. Everyone out of doors is in the same one, searching or not. */
function roomOf(state: GameState, id: ContestantId): string {
  const scene = visibleScene(state, id);
  return scene && scene.roomKind !== 'outdoors' ? `${scene.place}/${scene.room}` : 'outdoors';
}

/** Companions in sight and on the same side of every wall: outdoors with the player, or in their room. */
export function partyView(state: GameState): PartyMember[] {
  const room = roomOf(state, state.playerId);
  return companionsView(state)
    .filter(({ id, distance }) => distance !== null && roomOf(state, id) === room)
    .map(({ id, sex, apparentAge, isKiller, doing, distance }) => ({
      id,
      sex,
      apparentAge,
      ...(isKiller && { isKiller }),
      isAsleep: doing === 'sleeping',
      isBeside: distance === 0,
      position: (state.contestants[id] as Contestant).position,
      heading: null,
      hasStepped: false,
    }));
}

/** Only a single step is walked. Whoever has just turned up or got further is simply there. */
function walkedFrom(member: PartyMember, former: PartyMember | undefined): PartyMember {
  if (!former || member.isAsleep) return member;
  const way = DIRECTIONS.find((direction) => {
    const { x, y } = nextTile(former.position, direction);
    return x === member.position.x && y === member.position.y;
  });
  return { ...member, heading: way ?? former.heading, hasStepped: way !== undefined };
}

/** The party of the latest state, worked out once for each. */
export class Party {
  private state: GameState | null = null;
  /** The latest, and the one it followed from. */
  now: Snapshot = { members: [], player: { x: 0, y: 0 } };
  before: Snapshot | null = null;
  private key = '';
  private isNew = false;

  of(state: GameState): readonly PartyMember[] {
    if (state !== this.state) {
      this.before = this.state && this.now;
      this.state = state;
      const former = this.before?.members ?? [];
      const members = partyView(state).map((member) => walkedFrom(member, former.find(({ id }) => id === member.id)));
      this.now = { members, player: (state.contestants[state.playerId] as Contestant).position };
      const key = JSON.stringify(members);
      this.isNew ||= key !== this.key;
      this.key = key;
    }
    return this.now.members;
  }

  /** Whether they are to be drawn differently since this was last asked. */
  hasChanged(): boolean {
    const { isNew } = this;
    this.isNew = false;
    return isNew;
  }
}
