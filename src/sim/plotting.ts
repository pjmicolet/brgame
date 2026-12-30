import { clockAt, hoursToTicks } from './clock.ts';
import { isAlive } from './condition.ts';
import { CONFIG } from './config.ts';
import { foodOf, isAsleep, isHungry, npcOf, type Npc } from './factors.ts';
import { effectOf } from './feelings.ts';
import { areCompanions, companionsInSight, partyOf, record, tellPlayer, updateMind } from './groups.ts';
import { because, fromTrait, judge, type Factor, type Verdict } from './judge.ts';
import { distance } from './map.ts';
import { isInOtherRoom } from './places.ts';
import { nextInt } from './rng.ts';
import { caresAbout } from './siding.ts';
import type { CompanionHappening, Contestant, ContestantId, DraftState, GameState, MemoryKind, Plot, Reason } from './types.ts';
import { fromHostility, fromTime, isAbout, refusal, situation } from './violence.ts';

/** How NPCs come to plan the killing of a companion in their sleep, what they let slip of it, and why they give it up. */

const RULES = CONFIG.betrayal;
const ATTACK = CONFIG.violence.attack;

/** What can turn someone even against people they care about. */
const GRAVE: ReadonlySet<MemoryKind> = new Set(['attacked', 'attacked-dear', 'killed-companion', 'killed-dear', 'stole-food']);

const HINTS: ReadonlySet<CompanionHappening> = new Set(['spoke-darkly', 'sized-up', 'watched']);

/** Draws at random for the hint, if they give one. */
export function considerPlot(draft: DraftState, id: ContestantId): void {
  const me = npcOf(draft, id);
  if (!RULES.isOn || !me) return;
  if (me.mind.plot) reconsider(draft, me, me.mind.plot);
  else plan(draft, me);
  hint(draft, id);
}

/** They think about it once a day, and no more once they mean to leave. */
function plan(draft: DraftState, { id, mind }: Npc): void {
  const { time } = draft;
  const { day } = clockAt(time);
  const others = companionsInSight(draft, id);
  if (mind.plottedOn === day || mind.plan || others.length === 0) return;
  updateMind(draft, id, (current) => ({ ...current, plottedOn: day }));
  const me = npcOf(draft, id) as Npc;
  const [first] = others
    .map((other) => ({ other, verdict: weighPlot(draft, me, other) }))
    .filter(({ verdict }) => verdict.isYes)
    .sort((a, b) => b.verdict.score - a.verdict.score);
  if (!first) return;
  const { other, verdict } = first;
  const plot: Plot = { victim: other.id, since: time, reasons: verdict.reasons, hostility: hostilityTo(me, other, time), hinted: null };
  updateMind(draft, id, (current) => ({ ...current, plot }));
  record(draft, id, 'planned-to-kill', [other.id], verdict.reasons);
}

export function weighPlot(state: GameState, me: Npc, other: Contestant): Verdict {
  const { mind } = me;
  const { value, goal } = mind;
  const { time } = state;
  const rules = RULES.plot;
  if (value === 'no-killing') return refusal({ type: 'value', value });
  const isGrave = mind.memories.some(({ who, kind }) => who === other.id && GRAVE.has(kind));
  const isProtected = isAbout(mind, other.id) && goal.kind === 'protect';
  if (isProtected || (caresAbout(me, other.id, time) && !isGrave)) return refusal(because('cares-about', other.id));
  const goalPoints = isAbout(mind, other.id) ? ATTACK.target.score : ATTACK.goals[goal.kind];
  const fewer = Math.max(0, rules.fewLeft.below - state.contestants.filter(isAlive).length);
  const factors: Factor[] = [
    situation(rules.reluctance, 'used-to-company', other.id),
    fromTrait(mind, 'bold', rules.boldPercent),
    fromTrait(mind, 'loyal', rules.loyalPercent),
    fromTrait(mind, 'generous', rules.generousPercent),
    fromTrait(mind, 'honest', rules.honestPercent),
    { points: rules.values[value], reason: { type: 'value', value } },
    { points: goalPoints, reason: { type: 'goal', goal: goal.kind, target: goal.target } },
    ...fromHostility(me, other, time),
    fromTime(me, time, rules.byDay),
    { points: fewer * rules.fewLeft.each, reason: because('few-left') },
    ...me.ties.filter((tie) => tie.with === other.id).map(({ kind }) =>
      situation(ATTACK.ties[kind], ATTACK.ties[kind] > 0 ? 'bad-blood' : 'familiar-face', other.id)),
  ];
  if (foodOf(me) === 0) factors.push({ points: ATTACK.noFood, reason: { type: 'need', need: 'no-food' } });
  if (isHungry(me, time)) factors.push({ points: ATTACK.hungry, reason: { type: 'need', need: 'hungry' } });
  return judge(factors);
}

export const hostilityTo = (me: Npc, other: Contestant, now: number): number =>
  fromHostility(me, other, now).reduce((sum, { points }) => sum + points, 0);

// Giving it up

function reconsider(draft: DraftState, me: Npc, plot: Plot): void {
  const reasons = whyGiveUp(draft, me, plot);
  if (reasons === null) return;
  forgetPlot(draft, me.id);
  record(draft, me.id, 'gave-up-plan', [plot.victim], reasons);
}

/** Null if they do not. */
function whyGiveUp(state: GameState, me: Npc, plot: Plot): readonly Reason[] | null {
  const { victim, hostility } = plot;
  if (!areCompanions(state, me.id, victim)) return [because('no-longer-together', victim)];
  const other = state.contestants[victim] as Contestant;
  if (hostility - hostilityTo(me, other, state.time) >= RULES.softenedBy) return [whatSoftened(state, me, plot)];
  const { isYes, reasons } = weighPlot(state, me, other);
  return isYes ? null : reasons;
}

function whatSoftened({ talks, playerId, time }: GameState, { id, mind }: Npc, { victim, since }: Plot): Reason {
  const warmth = (memory: (typeof mind.memories)[number]) => effectOf(memory, time).affection;
  const [best] = mind.memories
    .filter((memory) => memory.who === victim && memory.time >= since && warmth(memory) > 0)
    .sort((a, b) => warmth(b) - warmth(a));
  const hasTalked = victim === playerId && talks.some((talk) => talk.with === id && talk.time >= since);
  if (best && !(hasTalked && best.kind === 'stood-by')) return { type: 'memory', memory: best.kind, of: victim, time: best.time };
  return because(hasTalked ? 'what-was-said' : 'used-to-company', victim);
}

export function forgetPlot(draft: DraftState, id: ContestantId): void {
  updateMind(draft, id, ({ plot: _, ...mind }) => mind);
}

// Being found out

/** Null unless the player was killed in their sleep by someone who had planned it. */
export function whyKilledAsleep({ contestants, playerId, history }: GameState): readonly Reason[] | null {
  const death = contestants[playerId]?.death;
  if (death?.cause !== 'killed' || !death.inSleep) return null;
  const plan = history.findLast(({ who, type, with: [victim] }) => who === death.by && type === 'planned-to-kill' && victim === playerId);
  return plan?.reasons ?? null;
}

// Letting something slip

/** Whether the player travels with them, and so has to have had a chance to notice. */
const isAroundPlayer = (state: GameState, id: ContestantId): boolean =>
  npcOf(state, state.playerId) === null && areCompanions(state, id, state.playerId);

/** Only counts if the player was there and awake. */
function hint(draft: DraftState, id: ContestantId): void {
  const { plot } = (npcOf(draft, id) as Npc).mind;
  if (!plot || !isAroundPlayer(draft, id)) return;
  const { most, everyHours } = RULES.hints;
  const times = plot.hinted?.times ?? 0;
  if (times >= most || (plot.hinted && draft.time - plot.hinted.at < hoursToTicks(everyHours))) return;
  const hasNoticer = companionsInSight(draft, id).some((one) => one.mind && one.id !== plot.victim && !isAsleep(one));
  const ways = ['spoke-darkly', 'sized-up', ...(hasNoticer ? (['watched'] as const) : [])] as const;
  const way = ways[nextInt(draft.rng, ways.length)] as (typeof ways)[number];
  if (!tellPlayer(draft, id, way, partyOf(draft, id))) return;
  updateMind(draft, id, (mind) => ({ ...mind, plot: { ...plot, hinted: { at: draft.time, times: times + 1 } } }));
  record(draft, id, 'gave-hint', [draft.playerId]);
}

// The right moment

/** Whether the player has yet to be told of a hint they gave. */
const isHintWaiting = ({ companionNews }: GameState, id: ContestantId): boolean =>
  companionNews.some(({ who, what }) => who === id && HINTS.has(what));

/** The victim is asleep right beside them, and nobody else who is near is awake. */
export function isReadyToKill(state: GameState, me: Npc, { victim, since, hinted }: Plot): boolean {
  const { time } = state;
  const other = state.contestants[victim] as Contestant;
  if (!areCompanions(state, me.id, victim) || !isAsleep(other) || isInOtherRoom(state, me, other)) return false;
  if (distance(me.position, other.position) > CONFIG.contact.distance) return false;
  if (time - since < hoursToTicks(RULES.planHours)) return false;
  const isFair = hinted !== null && time - hinted.at >= hoursToTicks(RULES.warningHours);
  if (isAroundPlayer(state, me.id) && (!isFair || isHintWaiting(state, me.id))) return false;
  return companionsInSight(state, victim).every((one) => one.id === me.id || isAsleep(one));
}
