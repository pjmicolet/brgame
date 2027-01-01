import { someone, strike, type Blow } from '../blows.ts';
import { isAsleep, npcOf } from '../factors.ts';
import { concludeFight, startFight } from '../fight.ts';
import { companionsInSight, partyOf, record, tellPlayer } from '../groups.ts';
import { qualityOf } from '../qualities.ts';
import { tellWitnesses } from '../melee.ts';
import { forgetPlot, isReadyToKill } from '../plotting.ts';
import { witnessKilling } from '../revenge/witnessing.ts';
import { leave } from '../social/leaving.ts';
import { kill } from '../run.ts';
import { addHarm, matesNearby, takeInHand } from '../sides.ts';
import { sleepThrough } from '../suspicion.ts';
import { CONFIG } from '../config.ts';
import type { ContestantId, DraftState, GameEvent, Plot } from '../types.ts';
import { bestWeapon } from '../violence.ts';
import { isInteractive, npcIn, tell } from './basics.ts';
import { begin, opening } from './beginning.ts';
import { breakUp, deadlyBlow, disturb, isLoadedGun, wakeHurt } from './betrayal.ts';
import { fightBetween, goOn } from './course.ts';

/** An NPC kills a companion in their sleep, as they had planned. The blow is the same as the player's. */

/** Null if they have no such plan, or it is not the moment. */
export function carryOutPlot(draft: DraftState, id: ContestantId): GameEvent[] | null {
  const me = npcOf(draft, id);
  const plot = me?.mind.plot;
  if (!me || !plot || !isReadyToKill(draft, me, plot)) return null;
  const { victim: victimId, reasons } = plot;
  forgetPlot(draft, id);
  record(draft, id, 'attacked', [victimId], reasons);
  const weapon = bestWeapon(me);
  const isShot = isLoadedGun(me, weapon);
  const blow = strike(draft, id, victimId, weapon, 'asleep');
  if (someone(draft, victimId).health <= blow.damage) return killSleeper(draft, id, plot, blow, isShot);
  return wakeVictim(draft, id, victimId, blow);
}

function killSleeper(draft: DraftState, id: ContestantId, { victim, reasons }: Plot, blow: Blow, isShot: boolean): GameEvent[] {
  const { weapon } = blow;
  const others = partyOf(draft, victim);
  const events = disturb(draft, victim, isShot);
  sleepThrough(draft, victim);
  const witnesses = tellWitnesses(draft, victim, id, 'killed-companion');
  witnessKilling(draft, victim, id, witnesses);
  events.push(...kill(draft, victim, 'killed', { by: id, weapon, inSleep: true }));
  tellPlayer(draft, id, 'killed-sleeper', others);
  concludeFight(draft, { ...deadlyBlow(id, victim, weapon), turns: 1 }, { end: 'death', by: id });
  const isSeen = companionsInSight(draft, id).some((one) => !isAsleep(one));
  const isDetermined = qualityOf(npcIn(draft, id).mind, 'determinism') >= CONFIG.betrayal.staysFromDeterminism;
  if (isSeen || !isDetermined) leave(draft, id, 'slipped-away', reasons);
  return events;
}

function wakeVictim(draft: DraftState, id: ContestantId, victimId: ContestantId, blow: Blow): GameEvent[] {
  const { playerId } = draft;
  const others = partyOf(draft, id);
  const isPlayerThere = matesNearby(draft, id).some((one) => one.id === playerId);
  const events = [...wakeHurt(draft, victimId, blow), ...breakUp(draft, id, victimId)];
  if (victimId !== playerId || !isInteractive(draft)) {
    if (!isPlayerThere) tellPlayer(draft, id, 'slipped-away', others);
    return [...events, ...fightBetween(draft, id, victimId, false)];
  }
  events.push(...begin(draft, id, 'they-attacked'));
  const begun = takeInHand(startFight(draft, id, playerId, false), id, blow.weapon);
  const fight = { ...begun, ...addHarm(begun, id, playerId, blow.damage) };
  events.push(...opening(draft, id, { ...fight, isSurprise: true }), tell(draft, id, { type: 'struck', by: 'them', ...blow }));
  goOn(draft, { fight, ending: null }, playerId, events);
  return events;
}
