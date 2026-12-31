import { interrupt } from '../actions.ts';
import { recordReaction, runFrom, weighReaction } from '../alarm.ts';
import { someone, strike, type Blow } from '../blows.ts';
import { CONFIG } from '../config.ts';
import { isAsleep, npcOf, type Npc } from '../factors.ts';
import { feelingToward, suspects } from '../feelings.ts';
import { startFight } from '../fight.ts';
import { companionsInSight, companionsOf, partyOf, record, separate, tellPlayer, unite } from '../groups.ts';
import { isGun } from '../items.ts';
import { tellWitnesses } from '../melee.ts';
import { witnessKilling } from '../revenge/witnessing.ts';
import { kinAmong } from '../social/joining.ts';
import { nextInt } from '../rng.ts';
import { kill } from '../run.ts';
import { addHarm, matesNearby, takeInHand } from '../sides.ts';
import { caresAbout, weighApproval } from '../siding.ts';
import { sleepThrough } from '../suspicion.ts';
import type { Contestant, ContestantId, DraftState, Fight, GameEvent, ItemType } from '../types.ts';
import { bestWeapon, itemInHand, weighAttacking } from '../violence.ts';
import { IN_FIGHT, isInteractive, npcIn, playerIn, tell } from './basics.ts';
import { interruptPlayer, opening } from './beginning.ts';
import { attackPlayer, fightBetween, goOn } from './course.ts';
import { attack } from './fighting.ts';

/** Turning on a companion: the player on theirs, awake or asleep, and an NPC on someone they suspect. */

export function attackCompanion(draft: DraftState, victimId: ContestantId, weapon = bestWeapon(playerIn(draft))): GameEvent[] {
  if (isAsleep(someone(draft, victimId))) return strikeSleeper(draft, victimId, weapon);
  breakUp(draft, draft.playerId, victimId);
  draft.encounter = { ...IN_FIGHT, other: victimId, stage: 'face-off', fight: null };
  return attack(draft, weapon);
}

/** The attacker leaves the group, along with any who side with them. It wakes everyone. */
export function breakUp(draft: DraftState, attackerId: ContestantId, victimId: ContestantId): GameEvent[] {
  const woken = companionsInSight(draft, victimId).flatMap(({ id }) => wake(draft, id));
  const helpers = matesNearby(draft, attackerId)
    .map(({ id }) => id)
    .filter((id) => id !== victimId && sidesWith(draft, id, attackerId, victimId));
  const unaware = companionsOf(draft, attackerId).filter(isAsleep).map(({ id }) => id);
  for (const id of [attackerId, ...helpers]) separate(draft, id, unaware);
  if (helpers.length > 0) unite(draft, [attackerId, ...helpers]);
  return woken;
}

function sidesWith(draft: DraftState, id: ContestantId, attackerId: ContestantId, victimId: ContestantId): boolean {
  const me = npcOf(draft, id);
  if (!me) return false;
  const affectionFor = (other: ContestantId) => feelingToward(me.mind, other, draft.time).affection;
  if (affectionFor(attackerId) <= affectionFor(victimId)) return false;
  const { isYes, reasons } = weighApproval(draft, me, attackerId, victimId);
  if (isYes) record(draft, id, 'sided-with', [attackerId, victimId], reasons);
  return isYes;
}

function wake(draft: DraftState, id: ContestantId): GameEvent[] {
  if (!isAsleep(someone(draft, id))) return [];
  if (id === draft.playerId) return interruptPlayer(draft);
  draft.contestants[id] = interrupt(someone(draft, id), draft.time).contestant;
  return [];
}

/** They wake before the harm is done, or what they slept for would heal it. */
export function wakeHurt(draft: DraftState, victimId: ContestantId, { damage }: Blow): GameEvent[] {
  const events = wake(draft, victimId);
  const victim = someone(draft, victimId);
  draft.contestants[victimId] = { ...victim, health: victim.health - damage };
  return events;
}

// In their sleep

export const isLoadedGun = ({ items }: Contestant, weapon: ItemType | null): boolean =>
  isGun(weapon) && (itemInHand(items, weapon)?.shots ?? 0) > 0;

function strikeSleeper(draft: DraftState, victimId: ContestantId, weapon: ItemType | null): GameEvent[] {
  const { playerId } = draft;
  const isShot = isLoadedGun(playerIn(draft), weapon);
  record(draft, playerId, 'attacked', [victimId]);
  draft.encounter = { ...IN_FIGHT, other: victimId, stage: 'fight', fight: null };
  const blow = strike(draft, playerId, victimId, weapon, 'asleep');
  if (someone(draft, victimId).health <= blow.damage) return killInSleep(draft, victimId, blow, isShot);
  return wakeToFight(draft, victimId, blow);
}

function wakeToFight(draft: DraftState, victimId: ContestantId, blow: Blow): GameEvent[] {
  const { playerId } = draft;
  wakeHurt(draft, victimId, blow);
  breakUp(draft, playerId, victimId);
  const begun = takeInHand(startFight(draft, playerId, victimId, false), playerId, blow.weapon);
  const fight = { ...begun, ...addHarm(begun, playerId, victimId, blow.damage) };
  const events = firstBlow(draft, victimId, fight, blow);
  goOn(draft, { fight, ending: null }, victimId, events);
  return events;
}

function killInSleep(draft: DraftState, victimId: ContestantId, blow: Blow, isShot: boolean): GameEvent[] {
  const { playerId } = draft;
  const fight = deadlyBlow(playerId, victimId, blow.weapon);
  const events = firstBlow(draft, victimId, fight, blow);
  disturb(draft, victimId, isShot);
  sleepThrough(draft, victimId);
  const witnesses = tellWitnesses(draft, victimId, playerId, 'killed-companion');
  witnessKilling(draft, victimId, playerId, witnesses);
  events.push(...kill(draft, victimId, 'killed', { by: playerId, weapon: blow.weapon, inSleep: true }));
  if (witnesses.length > 0) faceWitnesses(draft, witnesses);
  goOn(draft, { fight: { ...fight, turns: 1 }, ending: { end: 'death', by: playerId } }, victimId, events, victimId);
  return events;
}

export const deadlyBlow = (attackerId: ContestantId, victimId: ContestantId, weapon: ItemType | null): Fight => ({
  between: [attackerId, victimId], isSurprise: true, turns: 0, inHand: [weapon, null], hasPleaded: [false, false], offer: null,
});

const firstBlow = (draft: DraftState, victimId: ContestantId, fight: Fight, blow: Blow): GameEvent[] => [
  ...opening(draft, victimId, { ...fight, isSurprise: true }),
  tell(draft, victimId, { type: 'struck', by: 'you', ...blow, damage: null }),
];

/** Each of the others who sleep nearby may be woken by it. */
export function disturb(draft: DraftState, victimId: ContestantId, isShot: boolean): GameEvent[] {
  return companionsInSight(draft, victimId)
    .filter(isAsleep)
    .flatMap(({ id }) => (isShot || nextInt(draft.rng, 100) < CONFIG.betrayal.wakePercent ? wake(draft, id) : []));
}

/** Those who saw the player kill a companion run at once, or have it out with them next. */
function faceWitnesses(draft: DraftState, witnesses: readonly ContestantId[]): void {
  const { playerId } = draft;
  separate(draft, playerId, companionsOf(draft, playerId).filter(isAsleep).map(({ id }) => id));
  for (const id of witnesses) draft.contestants[id] = interrupt(someone(draft, id), draft.time).contestant;
  for (const id of witnesses) {
    const me = npcIn(draft, id);
    // Has run along with someone else.
    if (me.activity) continue;
    const reaction = weighReaction(me, { by: playerIn(draft), how: 'startled-close-by', wasAsleep: false, isWithKin: false }, draft.time);
    if (reaction.reaction === 'runs' && !weighAttacking(draft, me, playerIn(draft)).isYes) {
      recordReaction(draft, id, playerId, reaction);
      runFrom(draft, id, playerId);
    } else {
      draft.sightings = [...draft.sightings, id];
    }
  }
}

// Out of suspicion

/** An NPC attacks a companion whom they suspect, if they are ready to. Null if not. */
export function strikeFirst(draft: DraftState, id: ContestantId): GameEvent[] | null {
  const me = npcOf(draft, id);
  if (!me) return null;
  for (const suspect of matesNearby(draft, id)) {
    if (isAsleep(suspect) || !suspects(me.mind, suspect.id)) continue;
    if (suspect.id === draft.playerId && draft.encounter) continue;
    if (kinAmong(draft, id, suspect.id) || caresAbout(me, suspect.id, draft.time)) continue;
    const { isYes, reasons } = weighAttacking(apartFrom(draft, me), me, suspect);
    if (!isYes) continue;
    const others = partyOf(draft, id).filter((one) => one !== id);
    const isPlayerThere = matesNearby(draft, id).some((one) => one.id === draft.playerId);
    const woken = breakUp(draft, id, suspect.id);
    if (!isPlayerThere) tellPlayer(draft, id, 'slipped-away', others);
    if (suspect.id === draft.playerId && isInteractive(draft)) return [...woken, ...attackPlayer(draft, id, false, reasons)];
    record(draft, id, 'attacked', [suspect.id], reasons);
    return [...woken, ...fightBetween(draft, id, suspect.id, false)];
  }
  return null;
}

/** How things would stand if they were no longer companions: neither would count the others on their side. */
function apartFrom(draft: DraftState, { id }: Npc): DraftState {
  const apart = { ...draft };
  separate(apart, id);
  return apart;
}
