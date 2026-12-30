import {
  createGame,
  recordAction,
  startReplay,
  step,
  type Action,
  type Build,
  type GameOptions,
  type GameState,
  type Replay,
  type StepResult,
} from '../sim/index.ts';

/**
 * One run from its first moment to its last. This is the only place in the UI that creates or
 * advances the game, so everything needed to repeat a run passes through here in order, and is
 * recorded. Screens read states and never change them.
 */
export class Run {
  private current: GameState;
  private recording: Replay;

  constructor(build: Build, seed: number, options: GameOptions = {}) {
    this.current = createGame(seed, options);
    this.recording = startReplay(build, seed, options, this.current);
  }

  /** The latest state. A screen may still be showing an earlier one, such as during a fade. */
  get state(): GameState {
    return this.current;
  }

  /** Everything so far, without flags or anything from the UI. */
  get replay(): Replay {
    return this.recording;
  }

  /** Take one of the player's actions. A rejected action changes nothing. */
  act(action: Action): StepResult {
    const result = step(this.current, action);
    if (result.ok) {
      // Recorded first, so that if that fails the two still agree.
      this.recording = recordAction(this.recording, action, result.state);
      this.current = result.state;
    }
    return result;
  }
}
