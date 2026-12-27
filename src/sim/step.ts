import { actionCost, checkAction, completeAction } from './actions.ts';
import type {
  Action,
  Contestant,
  ContestantId,
  DraftState,
  GameEvent,
  GameState,
  RejectionReason,
  StepResult,
} from './types.ts';

export function isAlive(contestant: Contestant): boolean {
  return contestant.health > 0;
}

/** Who acts next. Ties go to the lowest id. Null once everyone is dead. */
export function nextActor(state: GameState): ContestantId | null {
  return state.contestants.find((c) => isAlive(c) && c.activity === null)?.id ?? null;
}

/** Take the player's action. The returned state is the next moment the clock needs a decision. */
export function step(state: GameState, action: Action): StepResult {
  return takeTurn(state, state.playerId, action);
}

/** Take one contestant's action. The player and NPCs both go through here. */
export function takeTurn(state: GameState, id: ContestantId, action: Action): StepResult {
  const actor = state.contestants[id];
  const reason = checkTurn(state, actor, action);
  if (reason !== null || actor === undefined) {
    return { ok: false, state, reason: reason ?? 'unknown-contestant' };
  }

  const draft: DraftState = {
    ...state,
    rng: { ...state.rng },
    sites: [...state.sites],
    contestants: [...state.contestants],
  };
  draft.contestants[id] = {
    ...actor,
    activity: {
      action: { ...action },
      startedAt: state.time,
      endsAt: state.time + actionCost(actor, action),
    },
  };
  const events = advanceClock(draft);
  return { ok: true, state: draft, events };
}

function checkTurn(
  state: GameState,
  actor: Contestant | undefined,
  action: Action,
): RejectionReason | null {
  if (actor === undefined) return 'unknown-contestant';
  if (!isAlive(actor)) return 'dead';
  if (nextActor(state) !== actor.id) return 'not-your-turn';
  return checkAction(state, actor, action);
}

/** Move the clock to when the next living contestant is free, finishing activities due then. */
function advanceClock(draft: DraftState): GameEvent[] {
  const freeTimes = draft.contestants
    .filter(isAlive)
    .map((contestant) => contestant.activity?.endsAt ?? draft.time);
  draft.time = Math.min(...freeTimes);

  const events: GameEvent[] = [];
  for (const { id } of draft.contestants) {
    const contestant = draft.contestants[id];
    if (!contestant || !isAlive(contestant) || contestant.activity?.endsAt !== draft.time) continue;
    const { activity } = contestant;
    const freed = { ...contestant, activity: null };
    draft.contestants[id] = freed;
    events.push(...completeAction(draft, freed, activity));
  }
  return events;
}
