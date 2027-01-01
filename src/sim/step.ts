import { actionCost, checkAction, collapse, completeAction, isEncounterAction } from './actions.ts';
import { arrive, closeIn, isAfterSomeone, keepUp } from './chase.ts';
import { assert } from './assert.ts';
import { findBodies } from './bystanders.ts';
import { clockAt, startOfDay } from './clock.ts';
import { hasDeparted, isAlive, isExhausted, nextHungerLoss } from './condition.ts';
import { updateContacts } from './contacts.ts';
import { attackCompanion, carryOutPlot, finishWatching, respond, say, strikeFirst, talkToCompanion } from './encounters.ts';
import { tellCompanionNews } from './companions.ts';
import { dropGoal, followGoals } from './goals.ts';
import { takeMatesAlong } from './getaway.ts';
import { decide, viewOf } from './npc.ts';
import { noticeLargePlaces } from './knowledge.ts';
import { record } from './groups.ts';
import { recordHiding } from './lives.ts';
import { recordVisit } from './visits.ts';
import { considerPlot } from './plotting.ts';
import { breakDawn, endIfDecided, killIfInZone, starve, wakeEndangered } from './run.ts';
import { scan } from './search.ts';
import { searchAround } from './search-around.ts';
import { nextLook, planLooks, takeLooks } from './looks.ts';
import { leaveAsleep, wakeCompanions } from './sleeping-companions.ts';
import { soundBreakIn } from './noises.ts';
import { tryCode } from './collar-tries.ts';
import { showing } from './noticing.ts';
import { putToSea } from './boat-trip.ts';
import { attackSoldier } from './soldier-fight.ts';
import { planGlance, takeGlance, type Glance } from './soldier-fire.ts';
import { isFacingPlayer } from './sides.ts';
import { considerOthers } from './social/considering.ts';
import type {
  Action,
  Contestant,
  ContestantId,
  Direction,
  DraftState,
  GameEvent,
  GameState,
  RejectionReason,
  StepResult,
} from './types.ts';

const CHANGES_PLACE: ReadonlySet<Action['type']> = new Set([
  'move', 'enter', 'go', 'leave', 'step', 'slip-away', 'sneak-past', 'flee',
]);

/** Who acts next. Ties go to the lowest id. Null once the run is over or nobody can act. */
export function nextActor(state: GameState): ContestantId | null {
  if (state.outcome !== null) return null;
  const isFree = (c: Contestant) =>
    isAlive(c) && hasDeparted(c, state.time) && c.activity === null;
  return state.contestants.find(isFree)?.id ?? null;
}

/**
 * Take the player's action, then let the NPCs act until the player can again. The events are only
 * those the player is part of, along with dawns and the end of the run.
 */
export function step(state: GameState, action: Action): StepResult {
  if (action?.type !== 'search-around') return stepOnce(state, action);
  const reason = checkTurn(state, state.contestants[state.playerId], action);
  return reason === null ? searchAround(state, stepOnce) : { ok: false, state, reason };
}

function stepOnce(state: GameState, action: Action): StepResult {
  const result = takeTurn(state, state.playerId, action);
  if (!result.ok) return result;
  const rest = playNpcs(result.state);
  const events = [...result.events, ...rest.events].filter(
    (event) => !('contestantId' in event) || event.contestantId === state.playerId,
  );
  if (rest.state.goals.length === 0) return { ok: true, state: rest.state, events };
  const draft = copyState(rest.state);
  events.push(...followGoals(draft, events));
  // Someone may have gone with the person they were looking for.
  events.push(...tellCompanionNews(draft));
  return { ok: true, state: draft, events };
}

/** Take one contestant's action. The player and NPCs both go through the same checks and costs. */
export function takeTurn(state: GameState, id: ContestantId, action: Action): StepResult {
  const draft = copyState(state);
  const events: GameEvent[] = [];
  const reason = act(draft, id, action, events);
  return reason === null ? { ok: true, state: draft, events } : { ok: false, state, reason };
}

/** Let NPCs act until someone without a mind of their own is free, or the run ends. */
export function playNpcs(state: GameState): { state: GameState; events: GameEvent[] } {
  const draft = copyState(state);
  const events: GameEvent[] = [];
  advanceClock(draft, events);
  for (let id = nextActor(draft); id !== null; id = nextActor(draft)) {
    if (!draft.contestants[id]?.mind) break;
    considerOthers(draft, id);
    considerPlot(draft, id);
    const struck = strikeFirst(draft, id) ?? carryOutPlot(draft, id);
    if (struck) {
      events.push(...struck, ...endIfDecided(draft, struck));
      advanceClock(draft, events);
      continue;
    }
    const npc = draft.contestants[id] as Contestant;
    if (!npc.mind) break;
    const { action, mind } = decide(viewOf(draft, id), npc.mind, draft.rng);
    draft.contestants[id] = { ...npc, mind };
    recordHiding(draft, id);
    recordVisit(draft, id);
    if (action.type === 'use-medicine') record(draft, id, 'used-medicine', [], [{ type: 'need', need: 'healing' }], { item: action.medicine });
    const reason = act(draft, id, action, events);
    if (reason !== null) throw new Error(`NPC ${id} chose ${JSON.stringify(action)}: ${reason}`);
  }
  events.push(...tellCompanionNews(draft));
  return { state: draft, events };
}

/** Everything that changes during a turn is replaced rather than edited, except these lists. */
export function copyState(state: GameState): DraftState {
  return {
    ...state,
    rng: { ...state.rng },
    sites: [...state.sites],
    contestants: [...state.contestants],
    contacts: [...state.contacts],
    fights: [...state.fights],
    history: [...state.history],
    traces: { ...state.traces },
  };
}

/** Start an action and run the clock, adding to `events`. Returns why not, if it is rejected. */
function act(
  draft: DraftState,
  id: ContestantId,
  action: Action,
  events: GameEvent[],
): RejectionReason | null {
  const actor = draft.contestants[id];
  const reason = checkTurn(draft, actor, action);
  if (reason !== null || actor === undefined) return reason ?? 'unknown-contestant';
  assert(action.type !== 'search-around', 'Only `step` can search around');
  const happened = actAtOnce(draft, actor, action);
  if (happened) {
    events.push(...happened, ...endIfDecided(draft, happened));
    advanceClock(draft, events);
    return null;
  }
  if (action.type === 'turn') {
    turnTo(draft, actor, action.facing);
    return null;
  }
  const endsAt = draft.time + actionCost(actor, action);
  draft.contestants[id] = {
    ...actor,
    activity: { action: { ...action }, startedAt: draft.time, endsAt },
  };
  if (action.type === 'attack-soldier') events.push(...attackSoldier(draft, action.soldier));
  takeMatesAlong(draft, id);
  advanceClock(draft, events);
  return null;
}

/** What is done without the clock running, or null for anything that takes time. */
function actAtOnce(draft: DraftState, actor: Contestant, action: Action): GameEvent[] | null {
  switch (action.type) {
    case 'scan':
      return scan(draft, actor);
    case 'say':
      return say(draft, action.line);
    case 'talk-to':
      return talkToCompanion(draft, action.companion);
    case 'attack-companion':
      return attackCompanion(draft, action.companion, action.weapon);
    case 'leave-asleep':
      return leaveAsleep(draft);
    case 'drop-goal':
      return dropGoal(draft, action.goalId);
    default:
      return isEncounterAction(action) ? respond(draft, action) : null;
  }
}

function turnTo(draft: DraftState, actor: Contestant, facing: Direction): void {
  const { location } = actor;
  if (!location?.stance) return;
  draft.contestants[actor.id] = { ...actor, location: { ...location, stance: { ...location.stance, facing } } };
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
 * At any one moment the order is dawn, hunger, those the announcement wakes, departures, then activities
 * that end. Sleep heals when it ends, so hunger comes first and can kill before it does. Leaving a closing
 * quadrant must therefore be finished before dawn, and a step that ends at dawn is judged by the
 * new day's zones. Activities ending together count as simultaneous when deciding the outcome.
 */
function advanceClock(draft: DraftState, events: GameEvent[]): void {
  events.push(...noticeLargePlaces(draft));
  while (draft.outcome === null && nextActor(draft) === null) {
    if (draft.flights) {
      events.push(...keepUp(draft));
      if (nextActor(draft) !== null) return;
    }
    planLooks(draft);
    const nextDawn = startOfDay(clockAt(draft.time).day + 1);
    const next = draft.contestants
      .filter(isAlive)
      .flatMap((c) => [nextHungerLoss(c, draft.time), c.activity?.endsAt ?? c.departsAt]);
    const shows = showing(draft.contestants[draft.playerId] as Contestant);
    const glance = planGlance(draft);
    draft.time = Math.min(nextDawn, nextLook(draft), glance?.time ?? Infinity, ...next);
    if (draft.time === nextDawn) events.push(...breakDawn(draft));
    if (draft.outcome === null) events.push(...starve(draft));
    if (draft.time === nextDawn && draft.outcome === null) events.push(...wakeEndangered(draft));
    if (draft.outcome === null) events.push(...departures(draft));
    if (draft.outcome === null) events.push(...finishActivities(draft));
    events.push(...noticeLargePlaces(draft));
    if (draft.outcome === null && glance) events.push(...faceSoldiers(draft, glance));
    if (draft.outcome === null) events.push(...takeLooks(draft, shows));
  }
}

function faceSoldiers(draft: DraftState, glance: Glance): GameEvent[] {
  const events = takeGlance(draft, glance);
  return [...events, ...endIfDecided(draft, events)];
}

function departures(draft: DraftState): GameEvent[] {
  const events = draft.contestants
    .filter((contestant) => isAlive(contestant) && contestant.departsAt === draft.time)
    .flatMap(({ id }): GameEvent[] => [{ type: 'departed', contestantId: id }, ...updateContacts(draft, id, true)]);
  return [...events, ...endIfDecided(draft, events)];
}

/**
 * Finish every activity due now, in order of id, then see whether that settled the run. Exhaustion
 * waits until here, so nobody collapses halfway through a step and loses the ground they covered.
 */
function finishActivities(draft: DraftState): GameEvent[] {
  const events: GameEvent[] = [];
  for (const { id } of draft.contestants) {
    const contestant = draft.contestants[id];
    if (!contestant || !isAlive(contestant) || contestant.activity?.endsAt !== draft.time) continue;
    if (isAfterSomeone(draft, id)) {
      events.push(...closeIn(draft, id));
      continue;
    }
    const { activity } = contestant;
    const freed = { ...contestant, activity: null };
    draft.contestants[id] = freed;
    const outcome = completeAction(draft, freed, activity);
    events.push(...outcome);
    if (activity.action.type === 'leave-by-boat') {
      events.push(...putToSea(draft, activity.action));
      continue;
    }
    if (activity.action.type === 'wake-companions') events.push(...wakeCompanions(draft));
    if (activity.action.type === 'open-collar') events.push(...tryCode(draft, activity.action));
    events.push(...killIfInZone(draft, id));
    if (activity.action.type === 'open-door') events.push(...soundBreakIn(draft, id, activity.action, outcome));
    if (draft.flights) events.push(...arrive(draft, id));
    if (CHANGES_PLACE.has(activity.action.type)) {
      findBodies(draft, id);
      events.push(...updateContacts(draft, id));
    }
    if (activity.action.type === 'watch') events.push(...finishWatching(draft));

    const now = draft.contestants[id];
    if (!now || !isAlive(now) || !isExhausted(now) || now.activity !== null) continue;
    // Nobody drops while they are face to face with someone.
    if (draft.encounter && (id === draft.playerId || isFacingPlayer(draft, id))) continue;
    draft.contestants[id] = collapse(now, draft.time);
    events.push({ type: 'collapsed', contestantId: id });
  }
  return [...events, ...endIfDecided(draft, events)];
}
