import { required } from '../assert.ts';
import { fire, handOver, moveItem } from '../blows.ts';
import { CONFIG } from '../config.ts';
import { rememberTalk } from '../conversation.ts';
import { THREAT_ANSWERS } from '../dialogue/threats.ts';
import { foodOf, isAsleep, npcOf } from '../factors.ts';
import { word } from '../facts.ts';
import { companionsInSight, record, tellPlayer } from '../groups.ts';
import { noticeEmpty, noticeLoaded } from '../gun-looks.ts';
import { because, type Factor } from '../judge.ts';
import { rethinkGoal, undergo } from '../lives.ts';
import { nextInt } from '../rng.ts';
import {
  fromProvocation, gunShownTo, weighCallingBluff, weighGivingIn, weighMinding, weighRunningOff,
} from '../threats.ts';
import type { ContestantId, Demand, DraftState, GameEvent, Item, ThreatAnswer } from '../types.ts';
import { bestWeapon, itemInHand, situation } from '../violence.ts';
import { change, encounterIn, npcIn, playerIn, tell } from './basics.ts';
import { considerAttack } from './course.ts';
import { speakColdly, walkOff } from './talk.ts';

/** The player demands food or a weapon from someone, and may have to show that the gun is loaded. */

const RULES = CONFIG.threats;

export function threaten(draft: DraftState, demand: Demand): GameEvent[] {
  const { other: id } = encounterIn(draft);
  const { playerId } = draft;
  record(draft, playerId, demand === 'food' ? 'demanded-food' : 'demanded-weapon', [id]);
  breakOffTalk(draft);
  upsetCompanions(draft, id);
  if (npcIn(draft, id).isKiller) {
    const reasons = [because('out-to-kill', id)];
    record(draft, id, 'stood-firm', [playerId], reasons);
    return speakColdly(draft, id, reasons);
  }
  return callsBluff(draft, id, demand) ?? answerThreat(draft, id, demand);
}

/** From now on they only face each other, and nobody has to talk. */
function breakOffTalk(draft: DraftState): void {
  const { talk, ...encounter } = encounterIn(draft);
  if (talk?.said.length) rememberTalk(draft, encounter.other, talk, 'parted');
  draft.encounter = { ...encounter, stage: 'face-off', cameToTalk: false };
}

function upsetCompanions(draft: DraftState, victimId: ContestantId): void {
  const { playerId } = draft;
  for (const { id } of companionsInSight(draft, playerId)) {
    const me = npcOf(draft, id);
    if (!me || isAsleep(me)) continue;
    const { isYes, reasons } = weighMinding(draft, me, victimId);
    if (!isYes) continue;
    const hasSaidSo = me.mind.memories.some(({ kind, who, time }) => kind === 'threatened-someone' && who === playerId && time === draft.time);
    undergo(draft, id, 'threatened-someone', playerId);
    record(draft, id, 'disapproved', [playerId, victimId], reasons);
    if (!hasSaidSo) tellPlayer(draft, id, 'argued', [playerId], because('was-threatened', victimId));
  }
}

const answer = (draft: DraftState, id: ContestantId, how: ThreatAnswer, items: readonly Item[] = []): GameEvent =>
  tell(draft, id, { type: 'threat-answered', answer: how, text: word(THREAT_ANSWERS[how], draft, id, null), items });

/** Null if they don't. May draw from the dice. */
function callsBluff(draft: DraftState, id: ContestantId, demand: Demand): GameEvent[] | null {
  const me = npcIn(draft, id);
  if (encounterIn(draft).hasFired || gunShownTo(me, playerIn(draft)) === null) return null;
  const { score, isYes, reasons } = weighCallingBluff(me, draft.playerId);
  if (!isYes || nextInt(draft.rng, 100) >= Math.min(RULES.bluff.most, score)) return null;
  record(draft, id, 'called-bluff', [draft.playerId], reasons);
  change(draft, { stage: 'bluff', demand });
  return [answer(draft, id, 'called-bluff')];
}

function answerThreat(draft: DraftState, id: ContestantId, demand: Demand): GameEvent[] {
  const { playerId } = draft;
  const me = npcIn(draft, id);
  const { isYes, reasons } = weighGivingIn(draft, me, demand, encounterIn(draft).hasFired ?? false);
  const provocation = fromProvocation(draft, me);
  undergo(draft, id, 'threatened', playerId);
  if (demand === 'food' && foodOf(me) === 0 && isYes) return [answer(draft, id, 'has-none')];
  if (isYes) {
    record(draft, id, 'gave-in', [playerId], reasons);
    return [demand === 'food' ? giveUpFood(draft, id) : giveUpWeapon(draft, id)];
  }
  const attack = strikeBack(draft, id, 'attacked', provocation);
  if (attack) return attack;
  const flight = weighRunningOff(draft, me);
  if (flight.isYes) {
    record(draft, id, 'walked-off', [playerId], flight.reasons);
    return [answer(draft, id, 'ran'), ...walkOff(draft, id)];
  }
  record(draft, id, 'stood-firm', [playerId], reasons);
  return [answer(draft, id, demand === 'food' && foodOf(me) === 0 ? 'has-none' : 'refused')];
}

/** Null if they would rather not. */
function strikeBack(draft: DraftState, id: ContestantId, how: ThreatAnswer, reason: Factor): GameEvent[] | null {
  const words = answer(draft, id, how);
  const attack = considerAttack(draft, id, false, [reason]);
  return attack && [words, ...attack];
}

function giveUpFood(draft: DraftState, id: ContestantId): GameEvent {
  const count = Math.ceil((foodOf(npcIn(draft, id)) * RULES.foodSharePercent) / 100);
  const items = Array.from({ length: count }, () => handOver(draft, id, draft.playerId));
  undergo(draft, id, 'robbed-by', draft.playerId);
  rethinkGoal(draft, id, 'robbed-by', draft.playerId);
  return answer(draft, id, 'gave-food', items);
}

function giveUpWeapon(draft: DraftState, id: ContestantId): GameEvent {
  const { items } = npcIn(draft, id);
  const weapon = required(itemInHand(items, bestWeapon(npcIn(draft, id))), `Contestant ${id} has no weapon to give up`);
  const given = moveItem(draft, id, draft.playerId, items.indexOf(weapon));
  undergo(draft, id, 'robbed-by', draft.playerId);
  return answer(draft, id, 'gave-weapon', [given]);
}

// After they have called the bluff

/** Uses up a shot, or only clicks. */
export function fireRound(draft: DraftState): GameEvent[] {
  const { other: id, demand } = encounterIn(draft);
  const { playerId } = draft;
  const weapon = required(gunShownTo(npcIn(draft, id), playerIn(draft)), `Player ${playerId} has no gun to fire`);
  if (fire(draft, playerId, weapon, 1) === null) return clickEmpty(draft, id, weapon);
  noticeLoaded(draft, id, playerId);
  change(draft, { stage: 'face-off', hasFired: true });
  const fired = tell(draft, id, { type: 'fired-round', weapon });
  return [fired, ...answerThreat(draft, id, required(demand, `Nothing was demanded from ${id}`))];
}

function clickEmpty(draft: DraftState, id: ContestantId, weapon: Item['type']): GameEvent[] {
  const { playerId } = draft;
  noticeEmpty(draft, id, playerId);
  undergo(draft, id, 'threatened', playerId);
  const click = tell(draft, id, { type: 'gun-clicked', weapon });
  const reason = situation(RULES.sawEmpty, 'gun-not-loaded', playerId);
  const attack = strikeBack(draft, id, 'attacks-empty', reason);
  if (attack) return [click, ...attack];
  record(draft, id, 'walked-off', [playerId], [reason.reason]);
  return [click, answer(draft, id, 'leaves-empty'), ...walkOff(draft, id)];
}

export function backDown(draft: DraftState): GameEvent[] {
  const { other: id } = encounterIn(draft);
  record(draft, draft.playerId, 'backed-down', [id]);
  undergo(draft, id, 'threatened', draft.playerId);
  undergo(draft, id, 'backed-down', draft.playerId);
  change(draft, { stage: 'face-off' });
  return [answer(draft, id, 'saw-back-down')];
}
