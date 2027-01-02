import { runFrom } from '../alarm.ts';
import { CONFIG } from '../config.ts';
import { isAboutRevenge, newTalk, rememberTalk, weighLettingGo } from '../conversation.ts';
import { targetOf } from '../own-goals.ts';
import { unwillingFor, WILL_NOT_TALK } from '../dialogue/remarks.ts';
import type { Npc } from '../factors.ts';
import { word } from '../facts.ts';
import { record } from '../groups.ts';
import { because } from '../judge.ts';
import { undergo } from '../lives.ts';
import { settlePlot } from '../plotting.ts';
import { earlierTalks, hasHadWords } from '../revenge/earlier-talks.ts';
import { giveUp } from '../revenge/grudge.ts';
import { goOnHunting, makePeace } from '../revenge/words.ts';
import { leave } from '../social/leaving.ts';
import { deriveRng, nextInt, RNG_STREAM } from '../rng.ts';
import { weighTalking } from '../talking.ts';
import type { ContestantId, DraftState, GameEvent, GameState, Reason, Talk, TalkOutcome } from '../types.ts';
import { refusal, situation, weighAttacking } from '../violence.ts';
import { testimonyOf } from '../warnings.ts';
import { change, conversationIn, encounterIn, npcIn, playerIn, tell } from './basics.ts';
import { stopForPlayer } from './beginning.ts';
import { attackPlayer, end, leaveBody, letRun } from './course.ts';

export function startTalking(draft: DraftState): GameEvent[] {
  const { other: otherId, cameToTalk, called, startled } = encounterIn(draft);
  const other = npcIn(draft, otherId);
  const wary = startled ? [situation(CONFIG.encounters.alarm.talk[startled], 'startled', draft.playerId)] : [];
  // A second talk about what the player did was meant to be the last. One that a demand broke off and that went on after it is still one.
  const hasSaidAll = new Set(earlierTalks(draft, other).map(({ time }) => time)).size > 1;
  const verdict = hasSaidAll ? refusal(because('had-it-out', draft.playerId)) : weighTalking(other, playerIn(draft), draft.time, wary);
  if (!hasSaidAll && (cameToTalk || verdict.isYes)) {
    const tree = treeFor(draft, other);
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

function treeFor(state: GameState, other: Npc): Talk['tree'] {
  if (!other.mind.revenge || targetOf(other.mind) !== state.playerId) return 'stranger';
  return hasHadWords(state, other) ? 'hunter-again' : 'hunter';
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
  if (talk && isAboutRevenge(talk)) return turnAway(draft);
  if (talk?.said.length) return finishTalk(draft, talk.tree === 'companion' ? 'stays' : 'parted');
  return stage === 'spoils' ? leaveBody(draft) : end(draft, 'parted');
}

/** The player leaves someone standing who is after them. */
function turnAway(draft: DraftState): GameEvent[] {
  const { outcome, reasons } = weighBrokenOff(draft);
  return finishTalk(draft, outcome, reasons);
}

/** What someone who is after the player does if the player ends the talk. That is an answer as well. */
export function weighBrokenOff(state: DraftState): { outcome: 'attacks' | 'leaves' | 'gives-up'; reasons: readonly Reason[] } {
  const { other, talk } = conversationIn(state);
  const { outcome, reasons } = weighLettingGo(state, npcIn(state, other), talk);
  if (outcome !== 'peace') return { outcome, reasons };
  // They might have let go of it, if they had been asked.
  return { outcome: talk.tree === 'hunter-again' ? 'gives-up' : 'leaves', reasons: [because('they-ended-it', state.playerId)] };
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
    case 'gives-up':
      record(draft, other, 'walked-off', [playerId], reasons);
      giveUp(draft, other, reasons);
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
      undergo(draft, other, 'talked-with', playerId);
      break;
    default:
  }
  settlePlot(draft, other);
  return [over, ...end(draft, 'parted')];
}
