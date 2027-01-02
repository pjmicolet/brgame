import { wake } from './actions.ts';
import { isAwareOf, learnAlive } from './awareness.ts';
import { loseToDeath } from './bystanders.ts';
import { clockAt, startOfDay } from './clock.ts';
import { isAlive, isCountedDead, nextHungerLoss } from './condition.ts';
import { CONFIG } from './config.ts';
import { areCompanions } from './groups.ts';
import { undergo } from './lives.ts';
import { forgetOldTraces } from './places.ts';
import type {
  Death,
  Contestant,
  ContestantId,
  DeathCause,
  DraftState,
  GameEvent,
  ItemType,
  Outcome,
} from './types.ts';
import { isInActiveZone, isInAnnouncedZone } from './in-zone.ts';
import { drawZones } from './zones.ts';

const hasLiveCollar = (contestant: Contestant): boolean =>
  isAlive(contestant) && contestant.collar === 'live';

/**
 * Start the day that begins at `draft.time`, or end the run if the last day is over.
 *
 * The announcement comes first and covers deaths and opened collars since the last dawn, up to but not including this
 * moment. Then the new zones kill whoever is inside, so those names are read out a day later.
 * Sleepers in a quadrant that was just announced wake up after that: see `wakeEndangered`.
 */
export function breakDawn(draft: DraftState): GameEvent[] {
  const { day } = clockAt(draft.time);
  if (day > CONFIG.run.days) return endLastDay(draft);

  const active = draft.zones.announced;
  const announced = draft.hasNoNewZones ? [] : drawZones(draft, active, day + 1);
  draft.zones = { active, announced };
  forgetOldTraces(draft);

  const lastDawn = startOfDay(day - 1);
  const dead = draft.contestants
    .filter((one) => isCountedDead(one, lastDawn, draft.time))
    .map(({ id }) => id);
  const remaining = draft.contestants.filter((one) => isAlive(one) && one.collarOpenedAt === undefined).length;

  const events: GameEvent[] = [{ type: 'dawn', day, active, announced, dead, remaining }];
  for (const id of dead) assureThoseAround(draft, id);
  for (const { id } of draft.contestants) events.push(...killIfInZone(draft, id));
  return [...events, ...endIfDecided(draft, events)];
}

/** Whoever is with the wearer of an open collar, or aware of them, does not believe it when the name is read out. */
function assureThoseAround(draft: DraftState, wearer: ContestantId): void {
  for (const { id } of draft.contestants) {
    if (areCompanions(draft, id, wearer) || isAwareOf(draft, id, wearer)) learnAlive(draft, id, wearer);
  }
}

/**
 * Wake sleepers in a quadrant that has just been announced, free to act at once. Comes after `starve`, so
 * that what the sleep gave them cannot save them. One that ends at this very moment is left to finish by itself.
 */
export function wakeEndangered(draft: DraftState): GameEvent[] {
  return draft.contestants.flatMap((contestant): GameEvent[] => {
    const { id, activity, position } = contestant;
    if (activity?.action.type !== 'sleep' || activity.endsAt === draft.time) return [];
    if (!isInAnnouncedZone(draft, position)) return [];
    const { contestant: woken, effect } = wake(contestant, draft.time);
    if (!effect) return [];
    draft.contestants[id] = woken;
    return [{ type: 'woken', contestantId: id, cause: 'zone-announced', ...effect }];
  });
}

/** Nobody is given a new day, so there is no announcement: only the collars and the result. */
function endLastDay(draft: DraftState): GameEvent[] {
  draft.zones = { active: [], announced: [] };
  const wearers = draft.contestants.filter(hasLiveCollar);
  const events = wearers.length > 1 ? wearers.flatMap(({ id }) => kill(draft, id, 'detonation')) : [];
  return [...events, ...endRun(draft, decidedOutcome(draft) ?? 'time-up')];
}

/** An active zone kills anyone inside it whose collar still works. */
export function killIfInZone(draft: DraftState, id: ContestantId): GameEvent[] {
  const contestant = draft.contestants[id];
  if (!contestant || !hasLiveCollar(contestant)) return [];
  return isInActiveZone(draft, contestant.position) ? kill(draft, id, 'kill-zone') : [];
}

/** Take a point of health from everyone whose hunger costs them one at this moment. */
export function starve(draft: DraftState): GameEvent[] {
  const events = draft.contestants.flatMap((contestant): GameEvent[] => {
    const { id, health } = contestant;
    if (!isAlive(contestant) || nextHungerLoss(contestant, draft.time - 1) !== draft.time) return [];
    if (health <= 1) return kill(draft, id, 'hunger');
    draft.contestants[id] = { ...contestant, health: health - 1 };
    return [];
  });
  return [...events, ...endIfDecided(draft, events)];
}

/** `killer` says who did it and with what, for `killed`. */
export function kill(
  draft: DraftState,
  id: ContestantId,
  cause: DeathCause,
  killer?: Pick<Death, 'inSleep'> & { by: ContestantId; weapon: ItemType | null },
): GameEvent[] {
  const contestant = draft.contestants[id] as Contestant;
  const death = { cause, time: draft.time, ...killer };
  draft.meetings = draft.meetings.filter(({ between }) => !between.includes(id));
  draft.contestants[id] = { ...contestant, health: 0, activity: null, death };
  // Those who are left when time runs out stayed together to the end.
  if (cause !== 'detonation') loseToDeath(draft, id);
  if (killer) undergo(draft, killer.by, 'killed-someone', id);
  const died: GameEvent = { type: 'died', contestantId: id, cause, ...killer };
  const { encounter, playerId } = draft;
  if (encounter?.other === id && isAlive(draft.contestants[playerId] as Contestant)) draft.seenDead = [...draft.seenDead, id];
  if (encounter === null || (encounter.other !== id && id !== playerId)) return [died];
  draft.encounter = null;
  // What follows a fight is up to whoever won it.
  if (id === playerId || cause === 'killed') return [died];
  return [died, { type: 'encounter-over', contestantId: playerId, otherId: id, how: 'they-died' }];
}

/**
 * End the run if one of these events was a death that settled it. Being alone is only a win once a
 * death has made it so: a game that starts with a single contestant runs its full length.
 * Leaving by boat settles it too.
 */
export function endIfDecided(draft: DraftState, events: readonly GameEvent[]): GameEvent[] {
  if (!events.some(({ type }) => type === 'died' || type === 'left-by-boat')) return [];
  const outcome = decidedOutcome(draft);
  return outcome ? endRun(draft, outcome) : [];
}

/** The player's own death counts first, even if everyone else died at the same moment. */
function decidedOutcome({ contestants, playerId, outlivesPlayer, aboard }: DraftState): Outcome | null {
  const alive = contestants.filter(isAlive);
  if (outlivesPlayer && alive.length > 1) return null;
  if (!alive.some(({ id }) => id === playerId)) return 'died';
  if (aboard) return 'escaped';
  return alive.length === 1 ? 'sole-survivor' : null;
}

function endRun(draft: DraftState, outcome: Outcome): GameEvent[] {
  draft.outcome = outcome;
  draft.encounter = null;
  draft.sightings = [];
  return [{ type: 'ended', outcome }];
}
