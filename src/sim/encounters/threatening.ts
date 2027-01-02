import { required } from '../assert.ts';
import { fire, noticeEmpty } from '../blows.ts';
import { CONFIG } from '../config.ts';
import { isAboutRevenge, rememberTalk } from '../conversation.ts';
import { THREAT_ANSWERS } from '../dialogue/threats.ts';
import { foodOf, isAsleep, npcOf } from '../factors.ts';
import { word } from '../facts.ts';
import { companionsInSight, record, tellPlayer } from '../groups.ts';
import { noticeLoaded } from '../gun-looks.ts';
import { because, type Factor } from '../judge.ts';
import { undergo } from '../lives.ts';
import { lastTime } from '../memories.ts';
import { endViolence } from '../modifiers.ts';
import { giveUp } from '../revenge/grudge.ts';
import { goOnHunting } from '../revenge/words.ts';
import { nextInt } from '../rng.ts';
import { giveUpFood, giveUpWeapon } from '../robbing.ts';
import {
  fromProvocation, gunShownTo, weighCallingBluff, weighGivingIn, weighMinding, weighRunningOff,
} from '../threats.ts';
import type { ContestantId, Demand, DraftState, GameEvent, Item, ThreatAnswer } from '../types.ts';
import { situation, weaponSeenOn } from '../violence.ts';
import { change, encounterIn, npcIn, playerIn, tell } from './basics.ts';
import { considerAttack } from './course.ts';
import { finishTalk, speakColdly, walkOff, weighBrokenOff } from './talk.ts';

/** The player demands food or a weapon from someone, and may have to show that the gun is loaded. */

const RULES = CONFIG.threats;

export function threaten(draft: DraftState, demand: Demand): GameEvent[] {
  const { other: id } = encounterIn(draft);
  const { playerId } = draft;
  record(draft, playerId, demand === 'food' ? 'demanded-food' : 'demanded-weapon', [id]);
  upsetCompanions(draft, id);
  const attack = breakOffTalk(draft);
  if (attack) return attack;
  if (npcIn(draft, id).isKiller) {
    const reasons = [because('out-to-kill', id)];
    record(draft, id, 'stood-firm', [playerId], reasons);
    return speakColdly(draft, id, reasons);
  }
  return callsBluff(draft, id, demand) ?? answerThreat(draft, id, demand);
}

/** From now on they only face each other, and nobody has to talk. Unless they attack instead: null if not. */
function breakOffTalk(draft: DraftState): GameEvent[] | null {
  const { talk, ...encounter } = encounterIn(draft);
  const { other } = encounter;
  if (talk?.tree === 'hunter-again') {
    const { outcome, reasons } = weighBrokenOff(draft);
    if (outcome === 'attacks') return finishTalk(draft, outcome, reasons);
    rememberTalk(draft, other, talk, 'gives-up');
    giveUp(draft, other, reasons);
  } else if (talk && (isAboutRevenge(talk) || talk.said.length > 0)) {
    rememberTalk(draft, other, talk, 'parted');
    goOnHunting(draft, other);
  }
  draft.encounter = { ...encounter, stage: 'face-off', cameToTalk: false };
  return null;
}

function upsetCompanions(draft: DraftState, victimId: ContestantId): void {
  const { playerId } = draft;
  for (const { id } of companionsInSight(draft, playerId)) {
    const me = npcOf(draft, id);
    if (!me || isAsleep(me)) continue;
    const { isYes, reasons } = weighMinding(draft, me, playerId, victimId);
    if (!isYes) continue;
    const hasSaidSo = lastTime(me.mind, 'threatened-someone', playerId) === draft.time;
    record(draft, id, 'disapproved', [playerId, victimId], reasons);
    undergo(draft, id, 'threatened-someone', playerId, { to: victimId, how: 'saw' });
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
  const player = playerIn(draft);
  const { isYes, reasons } = weighGivingIn(draft, me, player, demand, encounterIn(draft).hasFired ?? false);
  const provocation = fromProvocation(me, playerId, draft.time);
  const hasNone = demand === 'food' && foodOf(me) === 0;
  if (isYes && !hasNone) record(draft, id, 'gave-in', [playerId], reasons);
  undergo(draft, id, 'threatened', playerId);
  if (isYes) endViolence(draft, id, 'gave-in');
  if (isYes && hasNone) return [answer(draft, id, 'has-none')];
  if (isYes) {
    if (demand === 'food') return [answer(draft, id, 'gave-food', giveUpFood(draft, id, playerId))];
    return [answer(draft, id, 'gave-weapon', [giveUpWeapon(draft, id, playerId, weaponSeenOn(player, me))])];
  }
  const attack = strikeBack(draft, id, 'attacked', provocation);
  if (attack) return attack;
  const flight = weighRunningOff(draft, me, player);
  if (flight.isYes) {
    record(draft, id, 'walked-off', [playerId], flight.reasons);
    endViolence(draft, id, 'gave-in');
    return [answer(draft, id, 'ran'), ...walkOff(draft, id)];
  }
  endViolence(draft, id, 'fought-off');
  record(draft, id, 'stood-firm', [playerId], reasons);
  return [answer(draft, id, hasNone ? 'has-none' : 'refused')];
}

/** Null if they would rather not. */
function strikeBack(draft: DraftState, id: ContestantId, how: ThreatAnswer, reason: Factor): GameEvent[] | null {
  const words = answer(draft, id, how);
  const attack = considerAttack(draft, id, false, [reason]);
  return attack ? [words, ...attack] : null;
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
  endViolence(draft, id, 'fought-off');
  record(draft, id, 'walked-off', [playerId], [reason.reason]);
  return [click, answer(draft, id, 'leaves-empty'), ...walkOff(draft, id)];
}

export function backDown(draft: DraftState): GameEvent[] {
  const { other: id } = encounterIn(draft);
  record(draft, draft.playerId, 'backed-down', [id]);
  undergo(draft, id, 'threatened', draft.playerId);
  endViolence(draft, id, 'fought-off');
  undergo(draft, id, 'backed-down', draft.playerId);
  change(draft, { stage: 'face-off' });
  return [answer(draft, id, 'saw-back-down')];
}
