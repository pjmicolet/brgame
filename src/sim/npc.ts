import { CONFIG } from './config.ts';
import { findCompanions, linger, sneakUp, stayTogether } from './npc/company.ts';
import { createContext, type Decision } from './npc/context.ts';
import { goWarn, keepWaiting, passTime, pursueGoal, scatter } from './npc/errands.ts';
import { continueVisit, followVisit, lookForOthersOrAnswers, seekMedicine } from './npc/hospital.ts';
import { avoidOthers } from './npc/hiding.ts';
import { prowl, takeRevenge } from './npc/hunting.ts';
import { answerNoise } from './npc/noises.ts';
import { eat, leaveInTime, loadGun, recover, sleep, treatWounds } from './npc/needs.ts';
import { findFood } from './npc/searching.ts';
import { walk } from './npc/travel.ts';
import type { View } from './npc/view.ts';
import type { Rng } from './rng.ts';
import type { Mind } from './types.ts';

export type { Decision } from './npc/context.ts';
export { createMind } from './npc/mind.ts';
export { viewOf, type View } from './npc/view.ts';

/**
 * Choose what an NPC who is free to act does next. Draws on `rng`; changes nothing else.
 *
 * These are their priorities: the first step that comes up with something decides. A step that
 * returns null may still have changed `ctx.mind` or drawn on `rng`, so their order matters.
 */
export function decide(view: View, current: Mind, rng: Rng): Decision {
  const ctx = createContext(view, current, rng);
  followVisit(ctx);
  return (
    // Needs that will not wait.
    eat(ctx) ??
    leaveInTime(ctx) ??
    treatWounds(ctx) ??
    loadGun(ctx) ??
    sneakUp(ctx) ??
    sleep(ctx) ??
    // The others.
    linger(ctx) ??
    stayTogether(ctx) ??
    findCompanions(ctx) ??
    // The player is in sight, and they have something to tell them.
    goWarn(ctx, CONFIG.revenge.sightSteps) ??
    // Go on to where they were going.
    walk(ctx) ??
    scatter(ctx) ??
    avoidOthers(ctx) ??
    answerNoise(ctx) ??
    continueVisit(ctx) ??
    seekMedicine(ctx) ??
    recover(ctx) ??
    findFood(ctx) ??
    // Nothing pressing, so there is time for what they are here for.
    takeRevenge(ctx) ??
    prowl(ctx) ??
    // For a while they go back to where they last saw the player, whom they want to warn.
    goWarn(ctx, CONFIG.revenge.warn.seekSteps) ??
    keepWaiting(ctx) ??
    lookForOthersOrAnswers(ctx) ??
    pursueGoal(ctx) ??
    passTime(ctx)
  );
}
