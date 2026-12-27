import { actionCost, checkAction, collapse, completeAction } from './actions.ts';
import { clockAt, startOfDay } from './clock.ts';
import { hasDeparted, isAlive, isExhausted, nextHungerLoss } from './condition.ts';
import { breakDawn, endIfDecided, killIfInZone, starve } from './run.ts';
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

/** Who acts next. Ties go to the lowest id. Null once the run is over or nobody can act. */
export function nextActor(state: GameState): ContestantId | null {
  if (state.outcome !== null) return null;
  const isFree = (c: Contestant) =>
    isAlive(c) && hasDeparted(c, state.time) && c.activity === null;
  return state.contestants.find(isFree)?.id ?? null;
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
  if (state.outcome !== null) return 'run-over';
  if (actor === undefined) return 'unknown-contestant';
  if (!isAlive(actor)) return 'dead';
  if (!hasDeparted(actor, state.time)) return 'inside';
  if (nextActor(state) !== actor.id) return 'not-your-turn';
  return checkAction(state, actor, action);
}

/**
 * Move the clock until a living contestant is free or the run ends, stopping at every dawn, at every
 * departure from the base, and whenever hunger costs someone health.
 *
 * At any one moment the order is dawn, hunger, departures, then activities that end. Leaving a closing
 * quadrant must therefore be finished before dawn, and a step that ends at dawn is judged by the
 * new day's zones. Activities ending together count as simultaneous when deciding the outcome.
 */
function advanceClock(draft: DraftState): GameEvent[] {
  const events: GameEvent[] = [];
  while (draft.outcome === null && nextActor(draft) === null) {
    const nextDawn = startOfDay(clockAt(draft.time).day + 1);
    const next = draft.contestants
      .filter(isAlive)
      .flatMap((c) => [nextHungerLoss(c, draft.time), c.activity?.endsAt ?? c.departsAt]);
    draft.time = Math.min(nextDawn, ...next);
    if (draft.time === nextDawn) events.push(...breakDawn(draft));
    if (draft.outcome === null) events.push(...starve(draft));
    if (draft.outcome === null) events.push(...departures(draft));
    if (draft.outcome === null) events.push(...finishActivities(draft));
  }
  return events;
}

const departures = (draft: DraftState): GameEvent[] =>
  draft.contestants
    .filter((contestant) => isAlive(contestant) && contestant.departsAt === draft.time)
    .map(({ id }) => ({ type: 'departed', contestantId: id }));

/**
 * Finish every activity due now, in order of id, then see whether that settled the run. Exhaustion
 * waits until here, so nobody collapses halfway through a step and loses the ground they covered.
 */
function finishActivities(draft: DraftState): GameEvent[] {
  const events: GameEvent[] = [];
  for (const { id } of draft.contestants) {
    const contestant = draft.contestants[id];
    if (!contestant || !isAlive(contestant) || contestant.activity?.endsAt !== draft.time) continue;
    const { activity } = contestant;
    const freed = { ...contestant, activity: null };
    draft.contestants[id] = freed;
    events.push(...completeAction(draft, freed, activity), ...killIfInZone(draft, id));

    const now = draft.contestants[id];
    if (!now || !isAlive(now) || !isExhausted(now)) continue;
    draft.contestants[id] = collapse(now, draft.time);
    events.push({ type: 'collapsed', contestantId: id });
  }
  return [...events, ...endIfDecided(draft, events)];
}
