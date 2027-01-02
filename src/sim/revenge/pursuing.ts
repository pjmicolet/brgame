import { hoursToTicks } from '../clock.ts';
import { CONFIG } from '../config.ts';
import { type Npc, npcOf } from '../factors.ts';
import { record } from '../groups.ts';
import { because } from '../judge.ts';
import { targetOf } from '../own-goals.ts';
import { refusesToKill } from '../qualities.ts';
import type { Contestant, ContestantId, DraftState, Reason, Revenge } from '../types.ts';
import { bestWeapon, profileOf } from '../violence.ts';
import { giveUp, grudgeOf, updateRevenge } from './grudge.ts';
import { lookForThem } from './leads.ts';

const RULES = CONFIG.revenge;

/** Someone who is free thinks of their revenge: whether to go on, whether they are ready, and what they know. */
export function pursueRevenge(draft: DraftState, id: ContestantId): void {
  const me = npcOf(draft, id);
  const revenge = me?.mind.revenge;
  if (!me || !revenge) return;
  const why = reasonsToGiveUp(me, revenge, draft.time);
  if (why) return giveUp(draft, id, why);
  const isFit = me.health * 100 >= me.maxHealth * RULES.fitPercent;
  if (revenge.stage === 'recovering') {
    if (!isFit) return;
    const isArming = !refusesToKill(me.mind) && !isReallyArmed(me);
    if (!isArming) return setOut(draft, id, []);
    return updateRevenge(draft, id, { stage: 'arming', armUntil: draft.time + hoursToTicks(RULES.armHours) });
  }
  if (revenge.stage === 'arming') {
    if (isReallyArmed(me)) return setOut(draft, id, [because('well-armed')]);
    return draft.time >= (revenge.armUntil ?? 0) ? setOut(draft, id, [because('no-weapon-found')]) : undefined;
  }
  lookForThem(draft, id);
}

/** Why someone gives up, or null if they go on. */
function reasonsToGiveUp({ mind, health, maxHealth }: Npc, revenge: Revenge, now: number): readonly Reason[] | null {
  const target = targetOf(mind);
  const hours = (since: number) => (now - since) / hoursToTicks(1);
  if (mind.outlook === 'give-up') return [{ type: 'outlook', outlook: mind.outlook }];
  if (revenge.setOutAt === null) return hours(revenge.since) > RULES.recoverHours ? [because('never-recovered', target)] : null;
  // An empty stomach puts it off, and only wasting away puts an end to it.
  if (mind.isStarving && health * 100 < maxHealth * RULES.wastingPercent) return [{ type: 'need', need: 'hungry' }];
  if (hours(revenge.newsAt) > RULES.noLeadHours) return [because('no-lead', target)];
  return hours(revenge.setOutAt) > RULES.huntHours ? [because('long-hunt', target)] : null;
}

const isReallyArmed = (me: Contestant): boolean => profileOf(me.items, bestWeapon(me)).damage >= RULES.realWeaponDamage;

function setOut(draft: DraftState, id: ContestantId, reasons: readonly Reason[]): void {
  const me = npcOf(draft, id) as Npc;
  const { revenge } = me.mind;
  const target = targetOf(me.mind);
  updateRevenge(draft, id, { stage: 'hunting', setOutAt: draft.time, newsAt: draft.time });
  const health = because(revenge?.wrong.kind === 'hurt' ? 'fit-again' : 'fit-enough', target);
  record(draft, id, 'set-out', [target as ContestantId], [grudgeOf(me), health, ...reasons]);
  lookForThem(draft, id);
}
