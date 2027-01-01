import { companionsView, type Appearance, type ContestantId, type GameState, type Position } from '../sim/index.ts';

/** Which companions are in the picture with the player. */

export interface PartyMember extends Appearance {
  id: ContestantId;
  isAsleep: boolean;
  /** Where the player is, so drawn with them. The others in sight are drawn where they are. */
  isBeside: boolean;
  position: Position;
}

/** Companions in sight. Those out of sight or in another room are not there to draw. */
export function partyView(state: GameState): PartyMember[] {
  return companionsView(state)
    .filter(({ distance }) => distance !== null)
    .map(({ id, sex, apparentAge, isKiller, doing, distance }) => ({
      id,
      sex,
      apparentAge,
      ...(isKiller && { isKiller }),
      isAsleep: doing === 'sleeping',
      isBeside: distance === 0,
      position: (state.contestants[id] as GameState['contestants'][number]).position,
    }));
}

/** The party of the latest state, worked out once for each. */
export class Party {
  private state: GameState | null = null;
  private members: readonly PartyMember[] = [];
  private key = '';
  private isNew = false;

  of(state: GameState): readonly PartyMember[] {
    if (state !== this.state) {
      this.state = state;
      this.members = partyView(state);
      const key = JSON.stringify(this.members);
      this.isNew ||= key !== this.key;
      this.key = key;
    }
    return this.members;
  }

  /** Whether they are to be drawn differently since this was last asked. */
  hasChanged(): boolean {
    const { isNew } = this;
    this.isNew = false;
    return isNew;
  }
}
