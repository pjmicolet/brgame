import { markSeen } from './bystanders.ts';
import { CONFIG } from './config.ts';
import { isAsleep, npcOf, type Npc } from './factors.ts';
import { areCompanions, companionsInSight, record, tellPlayer, updateMind } from './groups.ts';
import { because } from './judge.ts';
import { undergo } from './lives.ts';
import { distance } from './map.ts';
import { targetOf } from './own-goals.ts';
import { isInOtherRoom } from './places.ts';
import { considerAvenging } from './revenge/taking-up.ts';
import { leave } from './social/leaving.ts';
import type { Contestant, ContestantId, DraftState, GameState, Killing, Loss } from './types.ts';

/** What those who slept through a killing make of it once they are awake. They only know who was there. */

const RULES = CONFIG.betrayal;

/** Someone is about to be killed. Whoever is still asleep beside them will have to find out. */
export function sleepThrough(draft: DraftState, victim: ContestantId): void {
  for (const sleeper of companionsInSight(draft, victim).filter(isAsleep)) {
    const suspects = companionsInSight(draft, sleeper.id).map(({ id }) => id).filter((id) => id !== victim);
    updateMind(draft, sleeper.id, (mind) => ({ ...mind, missed: [...mind.missed, { victim, suspects }] }));
  }
}

/** Someone who has woken up looks around for those who were killed meanwhile. */
export function noticeLosses(draft: DraftState, id: ContestantId): void {
  const { missed } = (npcOf(draft, id) as Npc).mind;
  if (missed.length === 0) return;
  updateMind(draft, id, (mind) => ({ ...mind, missed: [] }));
  const victims = missed.map(({ victim }) => victim);
  for (const { victim, suspects } of missed) {
    const hasFoundBody = findBody(draft, id, victim);
    if (hearFromWitness(draft, id, victim)) continue;
    suspect(draft, id, { victim, suspects: suspects.filter((one) => !victims.includes(one)) }, hasFoundBody);
  }
}

function findBody(draft: DraftState, id: ContestantId, victim: ContestantId): boolean {
  const me = draft.contestants[id] as Contestant;
  const body = draft.contestants[victim] as Contestant;
  const isNear = distance(me.position, body.position) <= RULES.bodyNearSteps && !isInOtherRoom(draft, me, body);
  if (isNear) {
    markSeen(draft, id, victim);
    undergo(draft, id, 'death', victim, { how: 'saw' });
  }
  record(draft, id, isNear ? 'found-body' : 'missed-someone', [victim]);
  return isNear;
}

/** A companion who saw it tells them. False if there is none. */
function hearFromWitness(draft: DraftState, id: ContestantId, victim: ContestantId): boolean {
  const killing = draft.killings.findLast((one) => one.victim === victim);
  if (!killing) return false;
  const { by, knownTo } = killing;
  const witness = companionsInSight(draft, id).find((one) => one.mind && !isAsleep(one) && one.id !== by && knownTo.includes(one.id));
  if (!witness) return false;
  draft.killings = draft.killings.map((one): Killing => (one === killing ? { ...one, knownTo: [...knownTo, id] } : one));
  markSeen(draft, id, victim);
  undergo(draft, id, 'death', victim, { how: 'told' });
  undergo(draft, id, 'killed-companion', by, { to: victim, how: 'told' });
  record(draft, id, 'learned-who', [witness.id, by, victim], [because('told-by', witness.id)]);
  avenge(draft, id, victim, by, witness.id);
  return true;
}

function suspect(draft: DraftState, id: ContestantId, { victim, suspects }: Loss, hasFoundBody: boolean): void {
  const { suspicionTimes } = RULES;
  const isOnlyOne = suspects.length === 1;
  // Someone who is just not there any more may have left.
  const times = hasFoundBody ? (suspicionTimes[Math.min(suspects.length, suspicionTimes.length) - 1] ?? 0) : 1;
  for (const one of suspects) {
    for (let i = 0; i < times; i++) undergo(draft, id, 'suspected', one, { to: victim });
    record(draft, id, 'suspected', [one, victim], [because(isOnlyOne ? 'only-one-there' : 'was-there', one)]);
    if (areCompanions(draft, id, one)) tellPlayer(draft, id, 'wary', [one]);
  }
  if (hasFoundBody) undergo(draft, id, 'found-companion-killed', null, { to: victim, how: 'saw' });
  const [only] = suspects;
  if (isOnlyOne && hasFoundBody && only !== undefined) avenge(draft, id, victim, only, null);
}

/** They may want revenge, and do not stay with the one they want it on. */
function avenge(draft: DraftState, id: ContestantId, victim: ContestantId, by: ContestantId, toldBy: ContestantId | null): void {
  if (!CONFIG.revenge.isOn) return;
  considerAvenging(draft, id, victim, by, toldBy);
  if (!wantsRevengeOn(draft, id, by) || !areCompanions(draft, id, by)) return;
  leave(draft, id, 'slipped-away', [toldBy === null ? because('only-one-there', by) : because('told-by', toldBy)]);
}

function wantsRevengeOn(state: GameState, id: ContestantId, target: ContestantId): boolean {
  const { mind } = npcOf(state, id) as Npc;
  return mind.revenge !== null && targetOf(mind) === target;
}
