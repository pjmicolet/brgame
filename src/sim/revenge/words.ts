import { hoursToTicks } from '../clock.ts';
import { isAlive } from '../condition.ts';
import { CONFIG } from '../config.ts';
import { fromFeelings, type Npc, npcOf, someone } from '../factors.ts';
import { record } from '../groups.ts';
import { because, type Factor, fromTrait, judge, type Verdict } from '../judge.ts';
import { undergo } from '../lives.ts';
import { lastTime } from '../memories.ts';
import type { ContestantId, DraftState, Feeling, GameState, Reason, Revenge, TalkRecord, Wrong } from '../types.ts';
import { lossOf, refusal, situation } from '../violence.ts';
import { earlierTalks, hasHadWords } from './earlier-talks.ts';
import { giveUp, grudgeOf, isAfter, updateRevenge } from './grudge.ts';

const RULES = CONFIG.revenge;

/** Whether someone who refuses to kill has come to tell this person what they did. */
export function wantsToConfront(state: GameState, id: ContestantId, otherId: ContestantId): boolean {
  const mind = npcOf(state, id)?.mind;
  return mind?.value === 'no-killing' && mind.revenge?.stage === 'hunting' && mind.goal.target === otherId;
}

/** Whether someone who would kill wants to hear the player out first. */
function weighHearingOut(me: Npc, playerId: ContestantId): Verdict {
  const { mind } = me;
  const { wrong } = mind.revenge as Revenge;
  const rules = RULES.hearOut;
  return judge([
    situation(rules.ready, 'no-harm-in-it', playerId),
    fromTrait(mind, 'calm', rules.calmPercent),
    fromTrait(mind, 'honest', rules.honestPercent),
    fromTrait(mind, 'trusting', rules.trustingPercent),
    fromTrait(mind, 'bold', rules.boldPercent),
    { points: rules.values[mind.value], reason: { type: 'value', value: mind.value } },
    { points: rules.kinds[wrong.kind], reason: grudgeOf(me) },
    ...(hasStarted(wrong) ? [situation(rules.startedIt, 'started-it', playerId)] : []),
  ]);
}

const hasStarted = ({ kind, wasAttacked }: Wrong): boolean => kind === 'hurt' && !wasAttacked;

/** Whether someone comes to the player with words, for now. */
export function wantsWords(state: GameState, id: ContestantId): boolean {
  const { playerId, accusations } = state;
  const me = npcOf(state, id);
  if (!me || !isAfter(me.mind, playerId)) return false;
  if (wantsToConfront(state, id, playerId)) return true;
  const [first, ...more] = earlierTalks(state, me);
  if (first) return more.length === 0 && isLeftOpen(state, me, first);
  return !accusations.some(({ by }) => by === id) && weighHearingOut(me, playerId).isYes;
}

/** Whether their talk with the player ended with them leaving, and nothing has come of it since. */
function isLeftOpen({ accusations, playerId }: GameState, { id, mind }: Npc, { outcome, time }: TalkRecord): boolean {
  const hasSpokenSince = accusations.some((one) => one.by === id && one.time > time);
  return outcome === 'leaves' && !hasSpokenSince && lastTime(mind, 'attacked', playerId) < time;
}

/** Whether someone who is after the player lets go of it. `said` is what the player's words did to them. */
export function weighPeace(state: GameState, me: Npc, said: Feeling): Verdict {
  const { playerId, time } = state;
  const player = someone(state, playerId);
  const { mind } = me;
  const { wrong } = mind.revenge as Revenge;
  const rules = RULES.peace;
  return judge([
    { points: rules.kinds[wrong.kind], reason: grudgeOf(me) },
    ...fromFeelings(me, [player], time),
    fromWords(said, rules.saidPercent, playerId),
    situation((player.stats.conversation - 5) * rules.perConversation, 'talked-round', playerId),
    fromTrait(mind, 'generous', rules.generousPercent),
    fromTrait(mind, 'calm', rules.calmPercent),
    fromTrait(mind, 'bold', rules.boldPercent),
    { points: rules.values[mind.value], reason: { type: 'value', value: mind.value } },
    ...(hasStarted(wrong) ? [situation(rules.startedIt, 'started-it', playerId)] : []),
    ...fromWeariness(state, me, 100),
  ]);
}

/** Whether a second talk without peace has them attack rather than give up. */
export function weighFighting(state: GameState, me: Npc, said: Feeling): Verdict {
  const { mind } = me;
  if (mind.value === 'no-killing') return refusal({ type: 'value', value: mind.value });
  const rules = RULES.fight;
  return judge([
    { points: rules.ready + rules.kinds[(mind.revenge as Revenge).wrong.kind], reason: grudgeOf(me) },
    fromWords(said, rules.saidPercent, state.playerId),
    fromTrait(mind, 'bold', rules.boldPercent),
    fromTrait(mind, 'trusting', rules.trustingPercent),
    fromTrait(mind, 'calm', rules.calmPercent),
    fromTrait(mind, 'generous', rules.generousPercent),
    ...fromWeariness(state, me, rules.wearyPercent),
  ]);
}

const fromWords = ({ affection, trust, fear }: Feeling, percent: number, playerId: ContestantId): Factor =>
  situation(((affection + trust - fear) * percent) / 100, 'what-was-said', playerId);

function fromWeariness({ time, playerId }: GameState, me: Npc, percent: number): Factor[] {
  const { setOutAt } = me.mind.revenge as Revenge;
  const { perHour, mostForHours, hurtPercent } = RULES.peace;
  const hours = setOutAt === null ? 0 : (time - setOutAt) / hoursToTicks(1);
  return [
    situation((Math.min(mostForHours, hours * perHour) * percent) / 100, 'long-hunt', playerId),
    situation((((lossOf(me) * hurtPercent) / 100) * percent) / 100, 'badly-hurt', playerId),
  ];
}

/** The player has talked them out of it. */
export function makePeace(draft: DraftState, id: ContestantId, reasons: readonly Reason[]): void {
  const { playerId, time } = draft;
  undergo(draft, id, 'made-peace', playerId);
  record(draft, id, 'made-peace', [playerId], reasons);
  giveUp(draft, id, [{ type: 'memory', memory: 'made-peace', of: playerId, time }]);
}

/** The player gave no answer that they could live with. Those who refuse to kill come back only once. */
export function goOnHunting(draft: DraftState, id: ContestantId): void {
  const me = npcOf(draft, id);
  if (!me?.mind.revenge || me.mind.goal.target !== draft.playerId) return;
  if (me.mind.value === 'no-killing' && hasHadWords(draft, me)) return;
  updateRevenge(draft, id, { isConfronting: false });
}

/** Someone says to the player's face what they did. False if they have nothing against them, or have only just said it. */
export function accuse(draft: DraftState, id: ContestantId): boolean {
  const { playerId, accusations, time } = draft;
  const mind = npcOf(draft, id)?.mind;
  if (!mind?.revenge || mind.goal.target !== playerId || accusations.some((one) => one.by === id && one.time === time)) return false;
  draft.accusations = [...accusations, { by: id, wrong: mind.revenge.wrong.kind, time }];
  return true;
}

export function confront(draft: DraftState, id: ContestantId, otherId: ContestantId): void {
  const me = npcOf(draft, id) as Npc;
  const { value, revenge } = me.mind;
  const why: readonly Reason[] = value === 'no-killing' ? [{ type: 'value', value }] : weighHearingOut(me, otherId).reasons.slice(0, 1);
  record(draft, id, 'confronted', [otherId], [grudgeOf(me), ...why], { wrong: (revenge as Revenge).wrong.kind });
  updateRevenge(draft, id, { isConfronting: true });
}

/** They have said what they came to say. If the other attacked them for it, it is not over, unless it was the second time. */
export function haveHadItOut(draft: DraftState, id: ContestantId): void {
  const me = npcOf(draft, id);
  const { target } = me?.mind.goal ?? {};
  if (!me?.mind.revenge?.isConfronting || target === undefined) return;
  const isCutShort = lastTime(me.mind, 'attacked', target) === draft.time && !hasHadWords(draft, me);
  // Only those who refuse to kill leave it at that.
  if (isCutShort || !isAlive(me) || me.mind.value !== 'no-killing') updateRevenge(draft, id, { isConfronting: false });
  else giveUp(draft, id, [because('had-it-out', target)]);
}
