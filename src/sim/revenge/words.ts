import { hoursToTicks } from '../clock.ts';
import { isAlive } from '../condition.ts';
import { CONFIG } from '../config.ts';
import { fromFeelings, type Npc, npcOf, someone } from '../factors.ts';
import { record } from '../groups.ts';
import { because, fromTrait, judge, type Verdict } from '../judge.ts';
import { undergo } from '../lives.ts';
import { memoriesOf } from '../memories.ts';
import type { ContestantId, DraftState, Feeling, GameState, Reason, Revenge, Wrong } from '../types.ts';
import { lossOf, situation } from '../violence.ts';
import { giveUp, grudgeOf, isAfter, updateRevenge } from './grudge.ts';

const RULES = CONFIG.revenge;

/** Whether someone who refuses to kill has come to tell this person what they did. */
export function wantsToConfront(state: GameState, id: ContestantId, otherId: ContestantId): boolean {
  const mind = npcOf(state, id)?.mind;
  return mind?.value === 'no-killing' && mind.revenge?.stage === 'hunting' && mind.goal.target === otherId;
}

/** Whether someone who would kill wants to hear the player out first. They do so once. */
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
  return !accusations.some(({ by }) => by === id) && weighHearingOut(me, playerId).isYes;
}

/** Whether someone who is after the player lets go of it. `said` is what the player's words did to them. */
export function weighPeace(state: GameState, me: Npc, said: Feeling): Verdict {
  const { playerId, time } = state;
  const player = someone(state, playerId);
  const { mind } = me;
  const { wrong, setOutAt } = mind.revenge as Revenge;
  const rules = RULES.peace;
  const hours = setOutAt === null ? 0 : (time - setOutAt) / hoursToTicks(1);
  return judge([
    { points: rules.kinds[wrong.kind], reason: grudgeOf(me) },
    ...fromFeelings(me, [player], time),
    situation(((said.affection + said.trust - said.fear) * rules.saidPercent) / 100, 'what-was-said', playerId),
    situation((player.stats.conversation - 5) * rules.perConversation, 'talked-round', playerId),
    fromTrait(mind, 'generous', rules.generousPercent),
    fromTrait(mind, 'calm', rules.calmPercent),
    fromTrait(mind, 'bold', rules.boldPercent),
    { points: rules.values[mind.value], reason: { type: 'value', value: mind.value } },
    ...(hasStarted(wrong) ? [situation(rules.startedIt, 'started-it', playerId)] : []),
    situation(Math.min(rules.mostForHours, hours * rules.perHour), 'long-hunt', playerId),
    situation((lossOf(me) * rules.hurtPercent) / 100, 'badly-hurt', playerId),
  ]);
}

/** The player has talked them out of it. */
export function makePeace(draft: DraftState, id: ContestantId, reasons: readonly Reason[]): void {
  const { playerId, time } = draft;
  undergo(draft, id, 'made-peace', playerId);
  record(draft, id, 'made-peace', [playerId], reasons);
  giveUp(draft, id, [{ type: 'memory', memory: 'made-peace', of: playerId, time }]);
}

/** The player gave no answer that they could live with. Those who refuse to kill come back once more at most. */
export function goOnHunting(draft: DraftState, id: ContestantId): void {
  const mind = npcOf(draft, id)?.mind;
  if (!mind?.revenge || mind.goal.target !== draft.playerId) return;
  const times = draft.accusations.filter(({ by }) => by === id).length;
  if (mind.value === 'no-killing' && times >= RULES.mostConfrontations) return;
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
  const { value } = me.mind;
  const why: readonly Reason[] = value === 'no-killing' ? [{ type: 'value', value }] : weighHearingOut(me, otherId).reasons.slice(0, 1);
  record(draft, id, 'confronted', [otherId], [grudgeOf(me), ...why]);
  updateRevenge(draft, id, { isConfronting: true });
}

/** They have said what they came to say. If the other attacked them for it, it is not over. */
export function haveHadItOut(draft: DraftState, id: ContestantId): void {
  const me = npcOf(draft, id);
  const { target } = me?.mind.goal ?? {};
  if (!me?.mind.revenge?.isConfronting || target === undefined) return;
  const isAttacked = memoriesOf(me.mind).some(({ kind, who, time }) => kind === 'attacked' && who === target && time === draft.time);
  // Only those who refuse to kill leave it at that.
  if (isAttacked || !isAlive(me) || me.mind.value !== 'no-killing') updateRevenge(draft, id, { isConfronting: false });
  else giveUp(draft, id, [because('had-it-out', target)]);
}
