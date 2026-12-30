import { recordReaction, weighReaction } from '../alarm.ts';
import { isAsleep } from '../factors.ts';
import { kinAmong } from '../social/joining.ts';
import type { DraftState, GameEvent } from '../types.ts';
import { change, encounterIn, npcIn, playerIn, tell } from './basics.ts';
import { comeFaceToFace } from './facing.ts';
import { startTalking, walkOff } from './talk.ts';
import { openThreat, planAgainstPlayer } from './threat-opening.ts';

const STARTLES = { 'you-approached': 'startled-close-by', 'you-called-out': 'startled' } as const;

/** The player speaks to someone who has not noticed them. */
export function speakTo(draft: DraftState, how: keyof typeof STARTLES): GameEvent[] {
  const { other } = encounterIn(draft);
  const wasAsleep = isAsleep(npcIn(draft, other));
  const events = comeFaceToFace(draft, how);
  const { encounter } = draft;
  const hasAttacked = encounter?.other !== other || encounter.stage !== 'face-off';
  if (hasAttacked) return events;
  // Those with something to say to the player are past being startled.
  if (!encounter.cameToTalk) events.push(...startle(draft, how, wasAsleep));
  const isCalm = draft.encounter?.stage === 'face-off' && draft.encounter.startled === undefined;
  if (!isCalm) return events;
  if (how === 'you-called-out') return [...events, ...startTalking(draft)];
  const plan = wasAsleep || encounter.cameToTalk ? null : planAgainstPlayer(draft, other);
  return plan ? [...events, ...openThreat(draft, other, plan)] : events;
}

function startle(draft: DraftState, how: keyof typeof STARTLES, wasAsleep: boolean): GameEvent[] {
  const { other } = encounterIn(draft);
  const { playerId } = draft;
  const isWithKin = kinAmong(draft, other, playerId) !== null;
  const reaction = weighReaction(npcIn(draft, other), { by: playerIn(draft), how: STARTLES[how], wasAsleep, isWithKin }, draft.time);
  recordReaction(draft, other, playerId, reaction);
  const told = tell(draft, other, { type: 'startled', reaction: reaction.reaction });
  switch (reaction.reaction) {
    case 'calms-down':
      return [told];
    case 'runs':
      return [told, ...walkOff(draft, other)];
    case 'backs-off':
    case 'raises-weapon':
      change(draft, { startled: reaction.reaction });
      return [told];
  }
}
