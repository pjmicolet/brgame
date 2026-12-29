import { CONFIG } from './config.ts';
import { foodOf, fromFeelings, fromPressure, readiness, type Npc } from './factors.ts';
import { because, fromTrait, judge, type Factor, type Verdict } from './judge.ts';
import type { Contestant } from './types.ts';
import { refusal } from './violence.ts';

/** Whether NPCs talk to someone, and answer them. See judge.ts for how they weigh things. */

const RULES = CONFIG.encounters;

const inTalk = (me: Npc, player: Contestant, now: number): Factor[] => [
  ...fromFeelings(me, [player], now),
  fromTrait(me.mind, 'trusting', RULES.talk.trustingPercent),
  {
    points: RULES.talk.goals[me.mind.goal.kind],
    reason: { type: 'goal', goal: me.mind.goal.kind, target: me.mind.goal.target },
  },
];

/** Whether to talk to the player at all. `more` is what else they have to go by. */
export function weighTalking(me: Npc, player: Contestant, now: number, more: readonly Factor[] = []): Verdict {
  if (me.isKiller) return refusal(because('out-to-kill', me.id));
  const { willing, noFood } = RULES.talk;
  return judge([
    ...more,
    ...inTalk(me, player, now),
    readiness(willing, player.id),
    fromPressure(me, now),
    ...(foodOf(me) === 0 ? [{ points: noFood, reason: { type: 'need', need: 'no-food' } } as const] : []),
  ]);
}

/** Whether to answer a question. */
export function weighAnswering(me: Npc, player: Contestant, question: 'name' | 'seen', now: number): Verdict {
  return judge([
    ...inTalk(me, player, now),
    readiness(RULES.talk[question], player.id),
    fromTrait(me.mind, 'honest', RULES.talk.honestPercent),
  ]);
}
