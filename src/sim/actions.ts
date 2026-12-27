import { CONFIG } from './config.ts';
import type {
  Action,
  Contestant,
  DraftState,
  GameEvent,
  GameState,
  RejectionReason,
  Ticks,
} from './types.ts';

/** Why a contestant who is free to act cannot do this, or null if they can. */
export function checkAction(
  _state: GameState,
  _contestant: Contestant,
  action: Action,
): RejectionReason | null {
  switch (action?.type) {
    case 'rest':
      return null;
    default:
      return 'invalid-action';
  }
}

export function actionCost(action: Action): Ticks {
  switch (action.type) {
    case 'rest':
      return CONFIG.actions.restHours * CONFIG.time.ticksPerHour;
  }
}

/** Apply the effects of a finished action to the draft. */
export function completeAction(
  _draft: DraftState,
  contestant: Contestant,
  action: Action,
): GameEvent[] {
  switch (action.type) {
    case 'rest':
      return [{ type: 'rested', contestantId: contestant.id }];
  }
}
