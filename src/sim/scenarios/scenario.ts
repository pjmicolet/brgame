import type { Rng } from '../rng.ts';
import { meetStranger, type Meeting } from '../staging/meeting.ts';
import type { DraftState, GameState } from '../types.ts';

/**
 * A situation to start in, for trying things out without playing towards it. It may only set up a
 * state that ordinary play could have led to.
 */
export interface Scenario {
  /** For a menu. */
  label: string;
  /** Hours that the others have been out by then. Less than a day. */
  hours: number;
  /** Since the player last slept, if not since the start. */
  awakeHours?: number;
  /** Changes to the island before anyone sets out. */
  prepare?: (draft: DraftState, rng: Rng) => void;
  /** Put the player in place. It is their turn when this is done. */
  set: (draft: DraftState, rng: Rng) => DraftState;
  /** What the player has done since. */
  then?: (state: GameState) => GameState;
  /** How many contestants it takes at least, the player included. One if left out. */
  needs?: number;
}

export const encounter = (label: string, hours: number, meeting: Meeting, awakeHours?: number): Scenario => ({
  label,
  hours,
  ...(awakeHours !== undefined && { awakeHours }),
  needs: 2,
  set: (draft, rng) => meetStranger(draft, rng, meeting),
});

/** The player comes across someone who has not noticed them. */
export const seenFirst = (label: string, hours: number, meeting: Pick<Meeting, 'strangerDoes' | 'strangerNeeds' | 'room' | 'isKiller'>): Scenario =>
  encounter(label, hours, {
    ...meeting,
    suits: () => true,
    characters: [],
    isRight: ({ encounter }) => encounter?.stage === 'spotted',
  });
