import { runFrom } from '../alarm.ts';
import { CONFIG } from '../config.ts';
import { newTalk, rememberTalk, weighLettingGo } from '../conversation.ts';
import { unwillingFor, WILL_NOT_TALK } from '../dialogue/remarks.ts';
import { word } from '../facts.ts';
import { record } from '../groups.ts';
import { because } from '../judge.ts';
import { undergo } from '../lives.ts';
import { settlePlot } from '../plotting.ts';
import { goOnHunting, makePeace } from '../revenge/words.ts';
import { leave } from '../social/leaving.ts';
import { deriveRng, nextInt, RNG_STREAM } from '../rng.ts';
import { weighTalking } from '../talking.ts';
import type { ContestantId, DraftState, GameEvent, GameState, Reason, TalkOutcome } from '../types.ts';
import { situation, weighAttacking } from '../violence.ts';
import { testimonyOf } from '../warnings.ts';
import { change, conversationIn, encounterIn, npcIn, playerIn, tell } from './basics.ts';
import { stopForPlayer } from './beginning.ts';
import { attackPlayer, end, leaveBody, letRun } from './course.ts';

export function startTalking(draft: DraftState): GameEvent[] {
  const { other: otherId, cameToTalk, called, startled } = encounterIn(draft);
  const other = npcIn(draft, otherId);
  const wary = startled ? [situation(CONFIG.encounters.alarm.talk[startled], 'startled', draft.playerId)] : [];
  const verdict = weighTalking(other, playerIn(draft), draft.time, wary);
  if (cameToTalk || verdict.isYes) {
    const { goal, revenge } = other.mind;
    const tree = revenge && goal.target === draft.playerId ? 'hunter' : 'stranger';
    const news = called === undefined ? null : testimonyOf(draft, called);
    change(draft, { stage: 'talk', talk: { ...newTalk(tree), news } });
    return [tell(draft, otherId, { type: 'agreed-to-talk' })];
  }
  record(draft, otherId, 'refused-talk', [draft.playerId], verdict.reasons);
  if (other.isKiller) return speakColdly(draft, otherId, verdict.reasons);
  if (startled === 'raises-weapon') return attackPlayer(draft, otherId, false, verdict.reasons);
  const text = partingWords(draft, otherId, verdict.reasons);
  return [tell(draft, otherId, { type: 'would-not-talk', ...(text !== null && { text }) }), ...walkOff(draft, otherId)];
}

/** A killer says a few words at most, and then goes for the player, unless too strong for them. */
export function speakColdly(draft: DraftState, id: ContestantId, reasons: readonly Reason[]): GameEvent[] {
  const words = tell(draft, id, { type: 'would-not-talk', text: word(WILL_NOT_TALK[unwillingFor(reasons)], draft, id, null) });
  const attack = weighAttacking(draft, npcIn(draft, id), playerIn(draft));
  return [words, ...(attack.isYes ? attackPlayer(draft, id, false, attack.reasons) : walkOff(draft, id))];
}

/** What someone says who will not talk. Null if they leave without a word. */
function partingWords(state: GameState, id: ContestantId, reasons: readonly Reason[]): string | null {
  // Words change nothing, so they do not use up any of the dice of the run.
  const rng = deriveRng(state.seed, RNG_STREAM.silences, id, state.time);
  if (nextInt(rng, 100) < CONFIG.encounters.talk.silentPercent) return null;
  return word(WILL_NOT_TALK[unwillingFor(reasons)], state, id, null);
}

export function talkToCompanion(draft: DraftState, id: ContestantId): GameEvent[] {
  draft.encounter = { other: id, stage: 'talk', isWatched: false, cameToTalk: false, asked: [], fight: null, talk: newTalk('companion') };
  stopForPlayer(draft, id);
  return [tell(draft, id, { type: 'agreed-to-talk' })];
}

export function walkOff(draft: DraftState, id: ContestantId): GameEvent[] {
  runFrom(draft, id, draft.playerId);
  return letRun(draft, id, 'they-left');
}

export function walkAway(draft: DraftState): GameEvent[] {
  const { stage, talk } = encounterIn(draft);
  if (talk?.tree === 'hunter') return turnAway(draft);
  if (talk?.said.length) return finishTalk(draft, talk.tree === 'companion' ? 'stays' : 'parted');
  return stage === 'spoils' ? leaveBody(draft) : end(draft, 'parted');
}

/** The player leaves someone standing who is after them. That is an answer as well. */
function turnAway(draft: DraftState): GameEvent[] {
  const { other, talk } = conversationIn(draft);
  const { outcome, reasons } = weighLettingGo(draft, npcIn(draft, other), talk);
  if (outcome !== 'peace') return finishTalk(draft, outcome, reasons);
  // They might have let go of it, if they had been asked.
  return finishTalk(draft, 'leaves', [because('they-ended-it', draft.playerId)]);
}

/** The end of a conversation. Someone who was asked to join has recorded their reasons already. */
export function finishTalk(draft: DraftState, outcome: TalkOutcome, reasons: readonly Reason[] = []): GameEvent[] {
  const { other, talk } = conversationIn(draft);
  const { playerId } = draft;
  rememberTalk(draft, other, talk, outcome);
  const isWarning = outcome === 'refuses' && talk.insisted === 'warned';
  const over = tell(draft, other, { type: 'talk-over', outcome, ...(isWarning && { isWarning }) });
  switch (outcome) {
    case 'attacks':
      return [over, ...attackPlayer(draft, other, false, reasons)];
    case 'leaves':
      record(draft, other, 'walked-off', [playerId], reasons);
      goOnHunting(draft, other);
      return [over, ...walkOff(draft, other)];
    case 'peace':
      makePeace(draft, other, reasons);
      break;
    case 'parts':
      leave(draft, other, 'parted', [because('they-ended-it', playerId)]);
      undergo(draft, other, 'turned-away', playerId);
      break;
    case 'parted':
    case 'stays':
      record(draft, other, 'talked', [playerId], [because('they-ended-it', playerId)]);
      break;
    default:
  }
  settlePlot(draft, other);
  return [over, ...end(draft, 'parted')];
}
