import { createGame, step, type Action, type GameOptions, type GameState, type StepResult } from '../sim/index.ts';

/**
 * One run from its first moment to its last. This is the only place in the UI that creates or
 * advances the game, so everything needed to repeat a run passes through here in order. Screens
 * read states and never change them.
 */
export class Run {
  private current: GameState;

  constructor(seed: number, options: GameOptions = {}) {
    this.current = createGame(seed, options);
  }

  /** The latest state. A screen may still be showing an earlier one, such as during a fade. */
  get state(): GameState {
    return this.current;
  }

  /** Take one of the player's actions. A rejected action changes nothing. */
  act(action: Action): StepResult {
    const result = step(this.current, action);
    if (result.ok) this.current = result.state;
    return result;
  }
}
