import { required } from '../assert.ts';
import { fire, strike } from '../blows.ts';
import { watchAttack } from '../bystanders.ts';
import { CONFIG } from '../config.ts';
import { weighHurting } from '../demeanour.ts';
import { record } from '../groups.ts';
import { because, fromTrait, judge, type Factor } from '../judge.ts';
import { undergo } from '../lives.ts';
import { tellWitnesses } from '../melee.ts';
import { nextInt } from '../rng.ts';
import { giveUpFood, giveUpWeapon } from '../robbing.ts';
import { loadedGunOf } from '../threats.ts';
import type { ContestantId, DraftState, Encounter, GameEvent, ItemType, Reason, Threat, ThreatMoment } from '../types.ts';
import { bestWeapon, situation, weaponSeenOn, weighAttacking } from '../violence.ts';
import { change, encounterIn, npcIn, playerIn, tell } from './basics.ts';
import { attackPlayer } from './course.ts';
import { flee } from './facing.ts';
import { walkOff } from './talk.ts';
import { speak } from './threat-opening.ts';

/** What the player does about someone who threatens them, and what comes of it. */

const RULES = CONFIG.threats;

type Defiance = keyof typeof RULES.defied;

function threatIn(draft: DraftState): Encounter & { threat: Threat } {
  const encounter = encounterIn(draft);
  return { ...encounter, threat: required(encounter.threat, `Contestant ${encounter.other} does not threaten the player`) };
}

// Defying them

export function refuse(draft: DraftState): GameEvent[] {
  const { other: id, threat } = threatIn(draft);
  if (threat.demand === 'food') undergo(draft, id, 'refused-food', draft.playerId);
  return defy(draft, id, 'was-refused');
}

export const callTheirBluff = (draft: DraftState): GameEvent[] => defy(draft, encounterIn(draft).other, 'was-doubted');

/** They carry it out, prove that the gun is loaded, or give up. */
function defy(draft: DraftState, id: ContestantId, how: Defiance): GameEvent[] {
  return carryOut(draft, id, how) ?? prove(draft, id, how) ?? leaveWith(draft, id, 'gives-up', because(how, draft.playerId));
}

/** They strike before the player can do anything. Null if they would rather not. */
function carryOut(draft: DraftState, id: ContestantId, how: Defiance, more: readonly Factor[] = []): GameEvent[] | null {
  const provocation = situation(RULES.defied[how], how, draft.playerId);
  const { isYes, reasons } = weighAttacking(draft, npcIn(draft, id), playerIn(draft), [provocation, ...more]);
  if (!isYes) return null;
  return [speak(draft, id, 'attacks'), ...attackPlayer(draft, id, true, reasons, true)];
}

/** Uses up a shot, and is heard. Null if they can't, have done so already, or would rather not. */
function prove(draft: DraftState, id: ContestantId, how: Defiance): GameEvent[] | null {
  const { threat } = threatIn(draft);
  const me = npcIn(draft, id);
  const gun = loadedGunOf(me);
  if (gun === null || threat.hasProved) return null;
  const { reluctance, boldPercent, wasDoubted } = RULES.proving;
  const { isYes, reasons } = judge([
    situation(-reluctance, 'no-harm-in-it', draft.playerId),
    situation(how === 'was-doubted' ? wasDoubted : 0, 'was-doubted', draft.playerId),
    fromTrait(me.mind, 'bold', boldPercent),
  ]);
  if (!isYes) return null;
  fire(draft, id, gun, 1);
  record(draft, id, 'fired-warning', [draft.playerId], reasons);
  change(draft, { threat: { ...threat, hasProved: true } });
  return [speak(draft, id, 'proves')];
}

function leaveWith(draft: DraftState, id: ContestantId, moment: ThreatMoment, reason: Reason): GameEvent[] {
  record(draft, id, 'walked-off', [draft.playerId], [reason]);
  return [speak(draft, id, moment), ...walkOff(draft, id)];
}

// Other ways out

/** The player really has none of it, which they may not believe. */
export function sayHaveNothing(draft: DraftState): GameEvent[] {
  const { other: id } = encounterIn(draft);
  const distrust = fromTrait(npcIn(draft, id).mind, 'trusting', -RULES.disbeliefPercent);
  return carryOut(draft, id, 'not-believed', [distrust]) ?? leaveWith(draft, id, 'finds-nothing', because('has-nothing', draft.playerId));
}

/** Only someone who can shoot can stop the player. */
export function runFromThreat(draft: DraftState): GameEvent[] {
  const { other: id } = encounterIn(draft);
  const shot = loadedGunOf(npcIn(draft, id)) === null ? null : carryOut(draft, id, 'ran-from-them');
  return shot ?? flee(draft);
}

/** Rolls the dice for whether they put up with it, which they do less each time. */
export function analyse(draft: DraftState): GameEvent[] {
  const { other: id, threat } = threatIn(draft);
  const { first, each, most } = RULES.stallingPercent;
  const risk = Math.min(most, first + each * threat.looks);
  change(draft, { threat: { ...threat, looks: threat.looks + 1 } });
  if (nextInt(draft.rng, 100) < risk) return defy(draft, id, 'kept-waiting');
  return [speak(draft, id, 'waits')];
}

// Giving in

export function handItOver(draft: DraftState): GameEvent[] {
  const { other: id, threat } = threatIn(draft);
  const { playerId } = draft;
  // Before they have what they came for, which might be a better weapon.
  const weapon = bestWeapon(npcIn(draft, id));
  const given: GameEvent[] = threat.demand === 'food'
    ? giveUpFood(draft, playerId, id).map((food) => tell(draft, id, { type: 'gave-food', food }))
    : [tell(draft, id, { type: 'gave-weapon', item: giveUpWeapon(draft, playerId, id, weaponSeenOn(npcIn(draft, id), playerIn(draft))) })];
  const { score, isYes, reasons } = weighHurting(draft, npcIn(draft, id), playerIn(draft));
  const isHurt = isYes && playerIn(draft).health > 1 && nextInt(draft.rng, 100) < Math.min(RULES.hurting.mostPercent, RULES.hurting.leastPercent + score);
  if (!isHurt) return [...given, ...leaveWith(draft, id, 'takes-it', because('got-what-they-wanted', playerId))];
  record(draft, id, 'hurt-anyway', [playerId], reasons);
  return [...given, speak(draft, id, 'takes-and-hurts'), hurt(draft, id, weapon), ...walkOff(draft, id)];
}

/** One blow or shot, which never kills. */
function hurt(draft: DraftState, id: ContestantId, weapon: ItemType | null): GameEvent {
  const { playerId } = draft;
  const blow = strike(draft, id, playerId, weapon, 'free');
  const player = playerIn(draft);
  const damage = Math.min(blow.damage, player.health - 1);
  draft.contestants[playerId] = { ...player, health: player.health - damage };
  undergo(draft, playerId, 'attacked', id);
  tellWitnesses(draft, playerId, id, 'attacked-companion');
  watchAttack(draft, playerId, id, [id, playerId]);
  return tell(draft, id, { type: 'struck', by: 'them', ...blow, damage });
}
