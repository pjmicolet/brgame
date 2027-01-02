import { isAlive } from '../condition.ts';
import { CONFIG } from '../config.ts';
import { areKin, type Npc, npcOf, someone } from '../factors.ts';
import { feelingToward } from '../feelings.ts';
import { areCompanions, record, updateMind } from '../groups.ts';
import { because, type Factor, fromTraits, fromValue, judge, type Verdict } from '../judge.ts';
import { fromGoal, isDevoted, targetOf, wants } from '../own-goals.ts';
import { qualityOf } from '../qualities.ts';
import { changeGoal } from '../lives.ts';
import { lastTime } from '../memories.ts';
import { partyIn } from '../sides.ts';
import type { Contestant, ContestantId, DraftState, Fight, Lead, Reason, Revenge, Wrong, WrongKind } from '../types.ts';
import { fromHostility, refusal, situation } from '../violence.ts';
import { giveUp } from './grudge.ts';
import { see } from './leads.ts';

const RULES = CONFIG.revenge;

const GRAVITY: Readonly<Record<WrongKind, number>> = { 'stole-food': 0, hurt: 1, 'killed-companion': 2, 'killed-kin': 3 };

/** Whether to want revenge for something. What the other did must be in their memory already. */
export function weighRevenge(me: Npc, target: ContestantId, wrong: Wrong, now: number): Verdict {
  const { mind } = me;
  const { outlook } = mind;
  const rules = RULES.takeUp;
  if (qualityOf(mind, 'aggression') < RULES.timidBelow) return refusal({ type: 'trait', trait: 'aggression', isHigh: false });
  const { victim } = wrong;
  const factors: Factor[] = [
    ...fromTraits(mind, victim === null ? rules.hurt : rules.killed),
    fromValue(mind, rules),
    ...fromGoal(mind, 'avenge', victim === null ? [] : [victim]),
    { points: rules.outlook[outlook], reason: { type: 'outlook', outlook } },
    ...fromHostility(me, { id: target } as Contestant, now),
  ];
  if (victim === null) {
    factors.push(
      situation(rules.hurt.base, 'no-harm-in-it', target),
      situation(((wrong.harm - RULES.harmPercent) * rules.morePercent) / 100, 'badly-hurt', target),
      wrong.wasAttacked ? situation(rules.wasAttacked, 'was-attacked', target) : situation(rules.startedIt, 'started-it', target),
    );
  } else {
    const loss = lossOf(me, victim);
    const fondness = (feelingToward(mind, victim, now).affection * rules.fondPercent) / 100;
    factors.push(
      situation(rules.killed.base, 'no-harm-in-it', target),
      situation(fondness + (loss === 'lost-kin' ? rules.kin : 0), loss, victim),
    );
  }
  return judge(factors);
}

const lossOf = (me: Npc, victim: ContestantId) => (areKin(me, victim) ? 'lost-kin' : 'lost-a-friend');

/** Those who live for someone else have no time for it, unless it was that person, or their own partner or family. */
function mayTakeUp({ mind, isKiller }: Npc, { kind, victim }: Wrong): boolean {
  if (isKiller || !mind.goal) return false;
  const { revenge } = mind;
  const isTheirs = kind === 'killed-kin' || (victim !== null && victim === targetOf(mind));
  if (isDevoted(mind) && !isTheirs) return false;
  return !revenge || GRAVITY[kind] > GRAVITY[revenge.wrong.kind];
}

/** Make revenge for something someone's goal. */
function takeUp(draft: DraftState, id: ContestantId, target: ContestantId, wrong: Wrong, reasons: readonly Reason[]): void {
  const lead: Lead = { position: wrong.position, time: wrong.time, from: wrong.toldBy, isChecked: false };
  const revenge: Revenge = {
    wrong,
    since: draft.time,
    stage: 'recovering',
    armUntil: null,
    setOutAt: null,
    heading: null,
    cameBy: null,
    newsAt: draft.time,
    lead,
    areas: [],
    spots: [],
    foundAt: null,
    isConfronting: false,
  };
  const { mind } = npcOf(draft, id) as Npc;
  const others = wrong.victim === null ? [target] : [target, wrong.victim];
  if (wants(mind, 'kill') && targetOf(mind) === target) updateMind(draft, id, (current) => ({ ...current, revenge }));
  else changeGoal(draft, id, { kind: 'kill', target, why: 'itself' }, reasons, target, revenge);
  record(draft, id, 'took-up-revenge', others, reasons, { wrong: wrong.kind });
}

/** Someone knows that `by` has killed `victim`, whom they cared about, and may want revenge. */
export function considerAvenging(draft: DraftState, id: ContestantId, victim: ContestantId, by: ContestantId, toldBy: ContestantId | null): void {
  const me = npcOf(draft, id);
  if (!me || !isAlive(someone(draft, by))) return;
  const killing = draft.killings.findLast((one) => one.victim === victim);
  const { position, time } = killing ?? { position: someone(draft, victim).position, time: draft.time };
  const kind = areKin(me, victim) ? 'killed-kin' : 'killed-companion';
  const wrong: Wrong = { kind, victim, harm: 0, wasAttacked: false, time, position, toldBy };
  if (!mayTakeUp(me, wrong)) return;
  const { isYes, reasons } = weighRevenge(me, by, wrong, draft.time);
  if (!isYes) return;
  const loss = lossOf(me, victim);
  const others = reasons.filter((reason) => reason.type !== 'situation' || reason.situation !== loss);
  takeUp(draft, id, by, wrong, [because(loss, victim), ...others]);
}

/** `by` took their food, in their sleep or by threat. */
export function avengeTheft(draft: DraftState, id: ContestantId, by: ContestantId, reason: Reason): void {
  const { position } = someone(draft, id);
  const wrong: Wrong = { kind: 'stole-food', victim: null, harm: 0, wasAttacked: false, time: draft.time, position, toldBy: null };
  if (mayTakeUp(npcOf(draft, id) as Npc, wrong)) takeUp(draft, id, by, wrong, [reason]);
}

/** A fight is over. Those who came out of it badly may want revenge, and those who made peace no longer do. */
export function takeStock(draft: DraftState, fight: Fight): void {
  if (!RULES.isOn) return;
  const everyone = [...partyIn(fight, 0), ...partyIn(fight, 1)];
  for (const id of everyone) {
    const me = npcOf(draft, id);
    if (!me || !isAlive(me)) continue;
    const target = targetOf(me.mind);
    if (me.mind.revenge && target !== null && everyone.includes(target)) {
      if (madePeace(me, target, draft.time)) {
        giveUp(draft, id, [{ type: 'memory', memory: 'made-peace', of: target, time: draft.time }]);
        continue;
      }
      // They have just seen them, wherever they go from here.
      if (isAlive(someone(draft, target))) see(draft, id, { position: me.position, time: draft.time, from: null, isChecked: true });
    }
    considerHarm(draft, id, fight);
  }
}

const madePeace = ({ mind }: Npc, id: ContestantId, now: number): boolean =>
  lastTime(mind, 'made-peace', id) === now;

function considerHarm(draft: DraftState, id: ContestantId, { harm = [], between }: Fight): void {
  const me = npcOf(draft, id) as Npc;
  const mine = harm.filter(({ to }) => to === id);
  const [worst] = [...mine].sort((a, b) => b.health - a.health || a.by - b.by);
  if (!worst || !isAlive(someone(draft, worst.by)) || madePeace(me, worst.by, draft.time)) return;
  // Companions add to it, and whoever did the most is held to account for all of it.
  const lost = mine.reduce((sum, { health }) => sum + health, 0);
  const percent = Math.floor((100 * lost) / me.maxHealth);
  if (percent < RULES.harmPercent) return;
  const wrong: Wrong = {
    kind: 'hurt',
    victim: null,
    harm: percent,
    wasAttacked: between[0] !== id && !areCompanions(draft, id, between[0]),
    time: draft.time,
    position: me.position,
    toldBy: null,
  };
  const { revenge } = me.mind;
  if (revenge && targetOf(me.mind) === worst.by) {
    // Beaten again. Either that makes it worse, or they have had enough.
    const { isYes, reasons } = weighRevenge(me, worst.by, wrong, draft.time);
    if (!isYes) return giveUp(draft, id, [because('badly-hurt', worst.by), ...reasons]);
    updateMind(draft, id, (mind) => ({ ...mind, revenge: { ...revenge, stage: 'recovering', armUntil: null, setOutAt: null } }));
    return;
  }
  if (!mayTakeUp(me, wrong)) return;
  const { isYes, reasons } = weighRevenge(me, worst.by, wrong, draft.time);
  if (isYes) takeUp(draft, id, worst.by, wrong, reasons);
}
