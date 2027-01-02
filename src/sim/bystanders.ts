import { isAwareOf } from './awareness.ts';
import { isAlive } from './condition.ts';
import { CONFIG } from './config.ts';
import { isAsleep, npcOf, someone } from './factors.ts';
import { areCompanions, companionsInSight, companionsOf, record, separate, tellPlayer } from './groups.ts';
import { undergo } from './lives.ts';
import { distance } from './map.ts';
import { isWalledOff } from './noticing.ts';
import type { Contestant, ContestantId, DraftState, GameState } from './types.ts';

/** Violence and death among others: who sees it happen, and who comes upon a body later. */

const canWatch = (state: GameState, one: Contestant, other: Contestant): boolean =>
  one.id !== other.id &&
  isAlive(one) &&
  !isAsleep(one) &&
  distance(one.position, other.position) <= CONFIG.social.sight &&
  !isWalledOff(state, one, other);

/** Whether someone sees what happens to a person whom they do not travel with. */
export const isWatching = (state: GameState, one: Contestant, victim: Contestant): boolean =>
  canWatch(state, one, victim) && isAwareOf(state, one.id, victim.id);

/** Who sees what one person does to another, without those who take part. */
export function watchersOf(
  state: GameState,
  victimId: ContestantId,
  by: ContestantId,
  fighting: readonly ContestantId[],
): ContestantId[] {
  const victim = someone(state, victimId);
  const isWithThem = (id: ContestantId) => areCompanions(state, id, victimId) || areCompanions(state, id, by);
  return state.contestants
    .filter((one) => !fighting.includes(one.id) && canWatch(state, one, victim))
    .filter(({ id }) => isWithThem(id) || isAwareOf(state, id, victimId))
    .map(({ id }) => id);
}

export function watchAttack(draft: DraftState, victim: ContestantId, by: ContestantId, fighting: readonly ContestantId[]): void {
  for (const id of watchersOf(draft, victim, by, fighting)) undergo(draft, id, 'watched-attack', by, { to: victim, how: 'saw' });
}

/** Someone is about to be killed. `companions` are those of the victim who see it, for whom it is a loss. Returns everyone who was there. */
export function watchKilling(
  draft: DraftState,
  victim: ContestantId,
  by: ContestantId,
  companions: readonly ContestantId[],
  fighting: readonly ContestantId[],
): ContestantId[] {
  const involved = [...new Set([...fighting, ...companions])];
  const watchers = watchersOf(draft, victim, by, involved);
  for (const id of watchers) undergo(draft, id, 'watched-killing', by, { to: victim, how: 'saw' });
  return [...involved, ...watchers];
}

/** Someone who has just moved comes upon those who were killed near there. */
export function findBodies(draft: DraftState, id: ContestantId): void {
  const me = npcOf(draft, id);
  if (!me || !isAlive(me)) return;
  // Those who slept through the killing of a companion have yet to take it in: see suspicion.ts.
  const isMissed = (victim: ContestantId) => me.mind.missed.some((loss) => loss.victim === victim);
  const isHere = (body: Contestant) =>
    distance(me.position, body.position) <= CONFIG.experiences.bodySeenSteps && !isWalledOff(draft, me, body);
  for (const { victim, companions, seenBy } of draft.killings) {
    if (seenBy.includes(id) || isMissed(victim) || !isHere(someone(draft, victim))) continue;
    markSeen(draft, id, victim);
    undergo(draft, id, companions.includes(id) ? 'found-companion-killed' : 'found-body', null, { to: victim, how: 'saw' });
  }
}

/** From here on, this body is nothing new to them. */
export function markSeen(draft: DraftState, id: ContestantId, victim: ContestantId): void {
  draft.killings = draft.killings.map((one) => (one.victim === victim ? { ...one, seenBy: [...one.seenBy, id] } : one));
}

/** Someone in a group died. Those who were there know it at once, unless they slept through it. */
export function loseToDeath(draft: DraftState, id: ContestantId): void {
  const others = companionsOf(draft, id).map((companion) => companion.id);
  if (others.length === 0) return;
  for (const { id: witness, mind } of companionsInSight(draft, id)) {
    if (mind?.missed.some(({ victim }) => victim === id)) continue;
    undergo(draft, witness, 'death', id, { how: 'saw' });
  }
  tellPlayer(draft, id, 'died', others);
  separate(draft, id);
  record(draft, id, 'died', others);
}
