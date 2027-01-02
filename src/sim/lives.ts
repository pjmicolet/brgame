import { required } from './assert.ts';
import { drawOwnGoal } from './character.ts';
import { clockAt, hoursToTicks, startOfDay } from './clock.ts';
import { isCountedDead, isStarving } from './condition.ts';
import { CONFIG } from './config.ts';
import { addExperience, changedBy, type Happening } from './experiences.ts';
import { feelingToward, isFondOf } from './feelings.ts';
import { THINGS } from './furniture.ts';
import { isAsleep } from './factors.ts';
import { companionsInSight, companionsOf, groupOf, record, updateMind, type Details } from './groups.ts';
import { because, fromTraits, judge, sumOf, type Factor, type Verdict } from './judge.ts';
import { fromGoal, isDevoted, isForHome, targetOf, wants } from './own-goals.ts';
import { qualityOf, refusesToKill } from './qualities.ts';
import { distance, quadrantAt, terrainAt } from './map.ts';
import { isBelievedAlive, isKnownAlive, lastTime, memoriesAbout, memoriesOf, recall, strengthOf } from './memories.ts';
import { changeMind, loseModifiers } from './modifiers.ts';
import { buildingOf, visibleScene } from './places.ts';
import { pressureAt } from './pressure.ts';
import { avengeTheft } from './revenge/taking-up.ts';
import { isInAnnouncedZone } from './in-zone.ts';
import type {
  Aim,
  Contestant,
  ContestantId,
  DraftState,
  ExperienceKind,
  Goal,
  Item,
  Memory,
  Mind,
  Outlook,
  Position,
  Reason,
  Revenge,
  SocialKind,
  SoloKind,
} from './types.ts';

/**
 * What people go through, with or without company, and what it does to them. Nothing happens here
 * without a cause in the run: this only notices what already took place, remembers it, and works
 * out how much hope is left.
 */

interface Npc extends Contestant {
  mind: Mind;
}

const RULES = CONFIG.lives;
const npcIn = (draft: DraftState, id: ContestantId): Npc => draft.contestants[id] as Npc;
const foodOf = ({ items }: Contestant): number => items.filter(({ kind }) => kind === 'food').length;

const isTogether = (draft: DraftState, id: ContestantId): boolean => companionsInSight(draft, id).some((one) => !isAsleep(one));

/** Live through something, and be changed by it a little. */
export function undergo(
  draft: DraftState,
  id: ContestantId,
  kind: ExperienceKind,
  who: ContestantId | null = null,
  known: Pick<Happening, 'to' | 'how'> = {},
): void {
  changeMind(draft, id, (mind) => addExperience(mind, { kind, who, time: draft.time, isTogether: isTogether(draft, id), ...known }));
}

/** Remember and record something. If much the same happened not long ago, it only changes them. */
function goThrough(draft: DraftState, id: ContestantId, kind: SoloKind, details?: Details): void {
  const { againAfterHours = 0 } = CONFIG.experiences.kinds[kind];
  if (draft.time - lastTime(npcIn(draft, id).mind, kind, null) < hoursToTicks(againAfterHours)) {
    changeMind(draft, id, (mind) => changedBy(mind, { kind, who: null, time: draft.time, isTogether: isTogether(draft, id) }));
    return;
  }
  record(draft, id, kind, [], [], details);
  undergo(draft, id, kind);
}

/** Take in what has happened since they were last free. */
export function reflect(draft: DraftState, id: ContestantId): void {
  if (!draft.contestants[id]?.mind) return;
  hearNews(draft, id);
  noticeTheft(draft, id);
  noticeFinds(draft, id);
  noticeHunger(draft, id);
  noticeDanger(draft, id);
  noticePlace(draft, id);
  noticeProgress(draft, id);
  noticeSolitude(draft, id);
  loseModifiers(draft, id);
  takeHeart(draft, id);
}

/** Take in the names read out at dawn, and give up a goal that has died with someone. */
function hearNews(draft: DraftState, id: ContestantId): void {
  const { day } = clockAt(draft.time);
  const { mind, ties } = npcIn(draft, id);
  if (mind.newsDay !== day) {
    const knows = (other: ContestantId) =>
      other === targetOf(mind) ||
      ties.some((tie) => tie.with === other) ||
      isFondOf(mind, other, draft.time) ||
      memoriesAbout(mind, other).some(({ kind }) => kind !== 'turned-away');
    const dead = draft.contestants.filter(
      (one) =>
        one.id !== id &&
        isCountedDead(one, startOfDay(mind.newsDay), startOfDay(day)) &&
        knows(one.id) &&
        isBelievedAlive(mind, one.id) &&
        !(one.collarOpenedAt !== undefined && isKnownAlive(mind, one.id)),
    );
    for (const { id: who } of dead) {
      undergo(draft, id, 'death', who, { how: 'told' });
      record(draft, id, 'heard-death', [who]);
    }
    updateMind(draft, id, (current) => ({ ...current, newsDay: day }));
  }

  const now = npcIn(draft, id).mind;
  const target = targetOf(now);
  const loss = recall(now, 'death', target);
  if (target === null || !loss) return;
  const goal = drawOwnGoal(draft.rng, now);
  changeGoal(draft, id, goal, [{ type: 'memory', memory: 'death', of: target, time: loss.time }], target);
}

export function changeGoal(
  draft: DraftState,
  id: ContestantId,
  aim: Aim,
  reasons: readonly Reason[],
  about: ContestantId | null = aim.target,
  revenge: Revenge | null = null,
): void {
  const { mind } = npcIn(draft, id);
  const { revenge: dropped } = mind;
  const before = required(mind.goal, `Contestant ${id} has no goal to change`);
  const goal = { ...aim, strength: before.strength };
  if (dropped && before.target !== null) record(draft, id, isSettled(before.target, reasons) ? 'settled-score' : 'gave-up-revenge', [before.target], reasons);
  updateMind(draft, id, (current) => ({ ...current, goal, revenge, looked: [], pursued: [], ...(revenge || dropped ? { route: '' } : {}) }));
  record(draft, id, 'changed-goal', about === null ? [] : [about], reasons, { goal });
}

/** Whether these reasons mean that it is over between them, and not just given up. */
const isSettled = (target: ContestantId, reasons: readonly Reason[]): boolean =>
  reasons.some(
    (reason) =>
      (reason.type === 'memory' && reason.of === target && (reason.memory === 'death' || reason.memory === 'made-peace')) ||
      (reason.type === 'situation' && reason.situation === 'had-it-out'),
  );

/** Being robbed makes some want to get even, and being saved makes some want to repay it. */
export function rethinkGoal(
  draft: DraftState,
  id: ContestantId,
  kind: SocialKind,
  who: ContestantId,
): void {
  const { mind, isKiller } = npcIn(draft, id);
  if (!mind?.goal || isKiller || isDevoted(mind)) return;
  const { avengeFromAggression, repayFromEmpathy } = RULES;
  const reason: Reason = { type: 'memory', memory: kind, of: who, time: draft.time };
  const isWrong = kind === 'stole-food' || kind === 'robbed-by' || kind === 'killed-companion';
  if (isWrong && qualityOf(mind, 'aggression') >= avengeFromAggression && !refusesToKill(mind)) {
    if (CONFIG.revenge.isOn) avengeTheft(draft, id, who, reason);
    else changeGoal(draft, id, { kind: 'kill', target: who, why: 'itself' }, [reason]);
  }
  if (kind === 'gave-last-food' && qualityOf(mind, 'empathy') >= repayFromEmpathy) {
    changeGoal(draft, id, { kind: 'find', target: who, why: 'itself' }, [reason]);
  }
}

function noticeTheft(draft: DraftState, id: ContestantId): void {
  if (!npcIn(draft, id).mind.isRobbed) return;
  updateMind(draft, id, (mind) => ({ ...mind, isRobbed: false }));
  goThrough(draft, id, 'robbed');
}

/** What the search they just finished turned up. */
function noticeFinds(draft: DraftState, id: ContestantId): void {
  for (const item of npcIn(draft, id).mind.searched?.found ?? []) noticeFind(draft, id, item);
}

function noticeFind(draft: DraftState, id: ContestantId, found: Item): void {
  if (found.kind === 'weapon') {
    goThrough(draft, id, 'found-weapon', { item: found.type });
  }
  if (found.kind !== 'food') return;
  if (npcIn(draft, id).mind.isStarving) {
    updateMind(draft, id, (current) => ({ ...current, isStarving: false }));
    goThrough(draft, id, 'saved-by-food');
  } else if (foodOf(npcIn(draft, id)) >= RULES.stockedUp) {
    goThrough(draft, id, 'stocked-up');
  }
}

function noticeHunger(draft: DraftState, id: ContestantId): void {
  const me = npcIn(draft, id);
  const since = draft.time - hoursToTicks(RULES.starvingAfterHours);
  // Once it has begun, only eating ends it.
  const isHungry = isStarving(me, me.mind.isStarving ? draft.time : since) && foodOf(me) === 0;
  if (me.mind.isStarving === isHungry) return;
  updateMind(draft, id, (mind) => ({ ...mind, isStarving: isHungry }));
  if (isHungry) goThrough(draft, id, 'starving');
}

/** Getting out of a closing area at the last moment. */
function noticeDanger(draft: DraftState, id: ContestantId): void {
  const me = npcIn(draft, id);
  const left = startOfDay(clockAt(draft.time).day + 1) - draft.time;
  const inClosingArea =
    me.collar === 'live' &&
    left <= hoursToTicks(RULES.closeCallHours) &&
    isInAnnouncedZone(draft, me.position);
  if (inClosingArea === me.mind.inClosingArea) return;
  updateMind(draft, id, (mind) => ({ ...mind, inClosingArea }));
  if (!inClosingArea) goThrough(draft, id, 'close-call');
}

/** Going into a building for the first time, only to see that someone else already has. */
function noticePlace(draft: DraftState, id: ContestantId): void {
  const me = npcIn(draft, id);
  const place = buildingOf(draft, me);
  if (place === null || me.mind.entered.includes(place)) return;
  const entered = [...me.mind.entered, place].slice(-RULES.placesRemembered);
  updateMind(draft, id, (mind) => ({ ...mind, entered }));
  const wasUs = companionsOf(draft, id).some(({ mind }) => mind?.entered.includes(place));
  const worthwhile = visibleScene(draft, id)?.things.filter(({ kind }) => THINGS[kind].suits.length > 0);
  if (wasUs || !worthwhile?.length || worthwhile.some(({ isOpened }) => !isOpened)) return;
  goThrough(draft, id, 'already-searched');
}

/** Things they do for their goal, each noted once in an area. */
function noticeProgress(draft: DraftState, id: ContestantId): void {
  const { deed } = npcIn(draft, id).mind;
  if (deed) updateMind(draft, id, (mind) => ({ ...mind, deed: null }));
  const me = npcIn(draft, id);
  const { goal, pursued } = me.mind;
  const wantsAnswers = goal?.why === 'answers';
  const isNew = (position: Position) => !pursued.some((other) => distance(other, position) === 0);
  if (deed?.type === 'holed-up') {
    if (!isNew(me.position)) return;
    pursue(draft, id, me.position);
    goThrough(draft, id, 'holed-up');
    return;
  }
  const area = quadrantAt(me.position);
  if (draft.time - me.departsAt < hoursToTicks(RULES.pursueAfterHours) || !isNew(area)) return;
  const base = draft.sites.find(({ kind }) => kind === 'base');
  if (goal?.kind === 'leave' && !wantsAnswers && terrainAt(draft.map, me.position) === 'beach') {
    pursue(draft, id, area);
    goThrough(draft, id, 'scouted-coast');
  } else if (
    wantsAnswers &&
    base &&
    distance(base.position, me.position) <= CONFIG.npc.nearBaseTiles
  ) {
    pursue(draft, id, area);
    goThrough(draft, id, 'watched-base');
  } else if (goal?.kind === 'find' && !companionsOf(draft, id).some((c) => c.id === goal.target)) {
    pursue(draft, id, area);
    if ((pursued.length + 1) % RULES.areasPerSearch === 0) goThrough(draft, id, 'searched-for');
  }
}

const pursue = (draft: DraftState, id: ContestantId, position: Position): void =>
  updateMind(draft, id, (mind) => ({ ...mind, pursued: [...mind.pursued, position] }));

function noticeSolitude(draft: DraftState, id: ContestantId): void {
  const { mind } = npcIn(draft, id);
  if (groupOf(draft, id)) {
    updateMind(draft, id, (current) => ({ ...current, aloneSince: draft.time }));
    return;
  }
  if (draft.time - mind.aloneSince < hoursToTicks(RULES.aloneHours)) return;
  updateMind(draft, id, (current) => ({ ...current, aloneSince: draft.time }));
  const isSociable = qualityOf(mind, 'empathy') >= RULES.lonelyFromEmpathy;
  const isMissing = wants(mind, 'company') || wants(mind, 'find');
  goThrough(draft, id, isMissing || isSociable ? 'lonely' : 'at-peace');
}

/** Note that they got out of someone's way, and why. */
export function recordHiding(draft: DraftState, id: ContestantId): void {
  const { mind } = npcIn(draft, id);
  if (mind.deed?.type !== 'hid') return;
  const { who, reasons } = mind.deed;
  updateMind(draft, id, (current) => ({ ...current, deed: null }));
  const lastOf = (type: string, hours: number) =>
    draft.history.findLastIndex(
      (entry) =>
        entry.who === id && entry.type === type && draft.time - entry.time < hoursToTicks(hours),
    );
  if (lastOf('hid', RULES.hidingEveryHours) >= 0) return;
  // The same encounter, so it is not told twice.
  const kept = lastOf('kept-away', 1);
  if (kept >= 0 && draft.history[kept]?.with.includes(who)) draft.history.splice(kept, 1);
  record(draft, id, 'hid', [who], reasons);
}

/** How much hope someone has, from who they are and what they remember. */
export const weighHope = (me: Npc, isAlone: boolean, now: number, threshold = 0): Verdict =>
  judge(hopeFactors(me, isAlone, now), threshold);

export function hopeFactors({ mind }: Npc, isAlone: boolean, now: number): Factor[] {
  const { deathPercent, company, days, hungry } = RULES.hope;
  const memories = memoriesOf(mind).map((memory): Factor => {
    const { hope } = CONFIG.experiences.kinds[memory.kind];
    // Losing someone they could not stand is no loss.
    const love = memory.who === null ? 0 : feelingToward(mind, memory.who, now).affection;
    const effect = memory.kind === 'death' ? -(love * deathPercent) / 100 : hope;
    return { points: effect * strengthOf(memory, now), reason: reasonOf(memory) };
  });
  const factors: Factor[] = [
    ...fromTraits(mind, RULES.hope),
    ...memories,
    { points: days * pressureAt(now), reason: because('days-running-out') },
  ];
  if (!isAlone) factors.push({ points: company, reason: because('used-to-company') });
  if (mind.isStarving) factors.push({ points: hungry, reason: { type: 'need', need: 'hungry' } });
  return factors;
}

const reasonOf = ({ kind, who, time }: Memory): Reason => ({ type: 'memory', memory: kind, of: who, time });

/** Lose hope or find it again. In between, things stay as they are. */
function takeHeart(draft: DraftState, id: ContestantId): void {
  const me = npcIn(draft, id);
  if (me.isKiller) return;
  const { lostBelow, foundFrom } = RULES.hope;
  const isAlone = groupOf(draft, id) === null;
  const isLost = me.mind.outlook !== 'steady';
  const { isYes, reasons } = weighHope(me, isAlone, draft.time, isLost ? foundFrom : lostBelow);
  if (isYes !== isLost) return;
  if (isLost) {
    updateMind(draft, id, (mind) => ({ ...mind, outlook: 'steady' }));
    record(draft, id, 'found-hope', [], reasons);
    return;
  }
  const { outlook, reason } = turnTo(me, isAlone);
  updateMind(draft, id, (mind) => ({ ...mind, outlook }));
  record(draft, id, 'lost-hope', [], [...reasons, ...(reason ? [reason] : [])], { outlook });
  const { goal } = me.mind;
  const next = (RULES.goalAfter as Partial<Record<Outlook, { from: readonly string[]; to: Goal['kind'] }>>)[outlook];
  if (!goal || isForHome(me.mind) || !next?.from.includes(goal.kind)) return;
  changeGoal(draft, id, { kind: next.to, target: null, why: 'itself' }, [{ type: 'outlook', outlook }]);
}

/** What someone does without hope depends on who they are. */
function turnTo({ mind }: Npc, isAlone: boolean): { outlook: Outlook; reason: Reason | null } {
  const { traits } = RULES.turnTo;
  const options: { outlook: Outlook; bonus: number; traits: Factor[] }[] = [
    { outlook: 'take-risks', bonus: 0, traits: fromTraits(mind, traits['take-risks']) },
    { outlook: 'give-up', bonus: sumOf(fromGoal(mind, 'giveUp')), traits: fromTraits(mind, traits['give-up']) },
  ];
  if (isAlone) {
    options.push({
      outlook: 'seek-company',
      bonus: sumOf(fromGoal(mind, 'seekCompany')),
      traits: fromTraits(mind, traits['seek-company']),
    });
  }
  const pointsOf = ({ bonus, traits }: (typeof options)[number]) =>
    traits.reduce((sum, { points }) => sum + points, bonus);
  const [best] = options.sort((a, b) => pointsOf(b) - pointsOf(a));
  const [main] = [...(best?.traits ?? [])].sort((a, b) => b.points - a.points);
  return { outlook: best?.outlook ?? 'give-up', reason: main && main.points > 0 ? main.reason : null };
}
