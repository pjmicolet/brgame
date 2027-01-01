import { conditionOf } from './appearance.ts';
import { isStarving } from './condition.ts';
import { CONFIG } from './config.ts';
import { foodOf, isHungry, type Npc } from './factors.ts';
import { fromTrait, judge, REFUSES_TO_KILL, refusesToKill, type Verdict } from './judge.ts';
import { fromFear, gunShownTo, loadedGunOf, threatShownTo } from './threats.ts';
import type { Contestant, Demeanour, DemeanourReading, Dread, GameState } from './types.ts';
import { fromHostility, refusal, situation } from './violence.ts';

/** What can be told of someone who threatens another: by how they speak, and by a close look at them. */

const RULES = CONFIG.threats;

const isBluffing = (me: Contestant, victim: Contestant): boolean =>
  loadedGunOf(me) === null && gunShownTo(victim, me) !== null;

/** Nobody bluffs calmly, so whoever is calm and has a gun can fire it. */
export function dreadOf(state: GameState, me: Npc, victim: Contestant): Dread {
  const { boldPercent, calmPercent, fearPercent, threatPercent, uneasyFrom, scaredFrom } = RULES.dread;
  const threat = Math.max(0, threatShownTo(state, me, victim));
  const { score } = judge([
    fromTrait(me.mind, 'bold', -boldPercent),
    fromTrait(me.mind, 'calm', -calmPercent),
    fromFear(me, victim.id, state.time, fearPercent),
    situation((threat * threatPercent) / 100, 'outmatched', victim.id),
  ]);
  if (score >= scaredFrom) return 'scared';
  return score >= uneasyFrom || isBluffing(me, victim) ? 'uneasy' : 'calm';
}

export const isHesitant = (state: GameState, me: Npc, victim: Contestant): boolean => dreadOf(state, me, victim) !== 'calm';

/** Whether they are the kind to hurt someone who has given in. */
export function weighHurting(state: GameState, me: Npc, victim: Contestant): Verdict {
  const { value } = me.mind;
  if (refusesToKill(me.mind)) return refusal(REFUSES_TO_KILL);
  const rules = RULES.hurting;
  return judge([
    situation(-rules.reluctance, 'no-harm-in-it', victim.id),
    situation(rules.mightFollow, 'might-follow', victim.id),
    fromTrait(me.mind, 'generous', rules.generousPercent),
    fromTrait(me.mind, 'honest', rules.honestPercent),
    fromTrait(me.mind, 'bold', rules.boldPercent),
    { points: rules.values[value], reason: { type: 'value', value } },
    ...fromHostility(me, victim, state.time),
  ]);
}

function demeanourOf(state: GameState, me: Npc, victim: Contestant, dread: Dread): Demeanour {
  if (weighHurting(state, me, victim).isYes) return 'cold';
  if (isStarving(me, state.time) || (foodOf(me) === 0 && isHungry(me, state.time))) return 'desperate';
  return dread === 'calm' ? 'steady' : 'nervous';
}

export function readingOf(state: GameState, me: Npc, victim: Contestant): DemeanourReading {
  const dread = dreadOf(state, me, victim);
  return { condition: conditionOf(me), dread, demeanour: demeanourOf(state, me, victim, dread) };
}
