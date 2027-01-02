import { wake } from '../actions.ts';
import { recordReaction, runFrom, weighReaction } from '../alarm.ts';
import { hoursToTicks } from '../clock.ts';
import { CONFIG } from '../config.ts';
import { areKin, isAsleep, type Npc, npcOf, someone } from '../factors.ts';
import { isFondOf } from '../feelings.ts';
import { fightItOut } from '../fight.ts';
import { areCompanions, partyOf, record, tellPlayer } from '../groups.ts';
import { because } from '../judge.ts';
import { undergo } from '../lives.ts';
import { lastTime } from '../memories.ts';
import { exchangeNews } from '../revenge/asking.ts';
import { isAfter } from '../revenge/grudge.ts';
import { noteFound } from '../revenge/leads.ts';
import { targetOf, wants } from '../own-goals.ts';
import { confront, haveHadItOut, wantsToConfront } from '../revenge/words.ts';
import type { Contestant, ContestantId, DraftState, GameEvent, GameState, Reason } from '../types.ts';
import { weighAttacking } from '../violence.ts';
import { helpOut, robSleeper } from './food.ts';
import { beSpokenTo, impress } from './impressions.ts';
import { joinUp, keepAway, kinAmong, weighJoining } from './joining.ts';
import { leave } from './leaving.ts';

const RULES = CONFIG.social;

/** What happens when an NPC attacks another. */
type Fights = (draft: DraftState, attacker: ContestantId, victim: ContestantId, isSurprise: boolean) => GameEvent[];

/**
 * Two NPCs have come close, and at least one of them has noticed the other. Returns what the player
 * may hear of it, and any deaths.
 */
export function meet(
  draft: DraftState,
  pair: readonly [ContestantId, ContestantId],
  noticedBy: readonly ContestantId[],
  fight: Fights = fightItOut,
): GameEvent[] {
  const noticed = noticedBy.map((id) => ({ id, other: pair[0] === id ? pair[1] : pair[0] }));
  for (const { id, other } of noticed) {
    impress(draft, id, other);
    noteFound(draft, id, other);
  }
  for (const { id, other } of noticed) {
    const events = attackOrRob(draft, id, other, !noticedBy.includes(other), fight);
    if (events) return events;
  }
  for (const { id, other } of noticed) {
    if (wantsToConfront(draft, id, other)) return haveItOut(draft, id, other, fight);
  }
  for (const { id, other } of noticed) exchangeNews(draft, id, other);
  for (const { id, other } of noticed) {
    const events = approach(draft, id, other, fight);
    if (events) return events;
  }
  return [];
}

/** Null if they do neither, and otherwise what came of it, as for `meet`. */
function attackOrRob(draft: DraftState, id: ContestantId, otherId: ContestantId, isSurprise: boolean, fight: Fights): GameEvent[] | null {
  const me = npcOf(draft, id);
  const other = npcOf(draft, otherId);
  if (!me || !other) return null;
  // Nobody lays a hand on the partner or family of a companion.
  if (kinAmong(draft, id, otherId)) return null;
  // Someone they met a moment ago may have made companions of the two.
  if (areCompanions(draft, id, otherId)) return null;
  // Those who only want food from a sleeper take it and go.
  if (isAsleep(other) && !me.isKiller && !isAfter(me.mind, otherId) && robSleeper(draft, id, otherId)) return [];
  const verdict = weighAttacking(draft, me, other);
  if (!verdict.isYes) return null;
  record(draft, id, 'attacked', [otherId], verdict.reasons);
  return fight(draft, id, otherId, isSurprise);
}

/** Someone tells another NPC to their face what they did. The other hears them out, or attacks. */
function haveItOut(draft: DraftState, id: ContestantId, otherId: ContestantId, fight: Fights): GameEvent[] {
  draft.contestants[otherId] = wake(draft.contestants[otherId] as Contestant, draft.time).contestant;
  beSpokenTo(draft, otherId, id);
  confront(draft, id, otherId);
  const verdict = weighAttacking(draft, npcOf(draft, otherId) as Npc, draft.contestants[id] as Contestant);
  const events: GameEvent[] = [];
  if (verdict.isYes && !kinAmong(draft, otherId, id)) {
    record(draft, otherId, 'attacked', [id], verdict.reasons);
    events.push(...fight(draft, otherId, id, false));
  }
  haveHadItOut(draft, id);
  return events;
}

/**
 * Someone thinks about joining a person they noticed, and if they like the idea, speaks up. Null
 * if they did not, and otherwise what came of it, as for `meet`.
 */
function approach(draft: DraftState, id: ContestantId, otherId: ContestantId, fight: Fights): GameEvent[] | null {
  const me = npcOf(draft, id);
  const other = npcOf(draft, otherId);
  if (!me || !other || me.isKiller) return null;
  // A companion who met them a moment ago may have brought the two together.
  if (areCompanions(draft, id, otherId)) return null;
  if (other.isKiller) {
    keepAway(draft, id, otherId, [because('known-killer', otherId)]);
    return null;
  }
  const kin = kinAmong(draft, id, otherId);
  if (kin && !areKin(me, otherId)) {
    // Whoever has a partner or relative among the others is the one to speak to them.
    impress(draft, ...kin);
    return approach(draft, ...kin, fight);
  }
  if (isAsleep(other) && !isFondOf(me.mind, otherId, draft.time)) return null;
  helpOut(draft, id, otherId);
  helpOut(draft, otherId, id);
  const proposal = propose(draft, id, otherId);
  if (!proposal) return null;

  const isUnaware = draft.meetings.some(({ between, aware }) => between.includes(id) && between.includes(otherId) && !aware.includes(otherId));
  const wasAsleep = isAsleep(other);
  if (wasAsleep) draft.contestants[otherId] = wake(someone(draft, otherId), draft.time).contestant;
  beSpokenTo(draft, otherId, id);
  const alarmed = isUnaware ? startle(draft, id, otherId, wasAsleep, fight) : null;
  if (alarmed) return alarmed;

  const reasons = askEveryone(draft, id, proposal);
  if (!reasons) return [];
  const { mine, theirs } = proposal;
  if (mine.length === 1) leave(draft, id, 'parted', proposal.reasons);
  if (theirs.length === 1) leave(draft, otherId, 'parted', reasons.get(otherId) ?? []);
  joinUp(draft, mine, theirs, reasons);
  for (const [side, others] of [[mine, theirs], [theirs, mine]] as const) {
    for (const newcomer of others) tellPlayer(draft, newcomer, 'brought', side);
  }
  return [];
}

/** Who would travel together, and why the one who speaks up wants it. */
interface Proposal {
  mine: readonly ContestantId[];
  theirs: readonly ContestantId[];
  reasons: readonly Reason[];
}

/** Whom someone would bring together with whom. Null if they don't want to, or can't. */
function propose(draft: DraftState, id: ContestantId, otherId: ContestantId): Proposal | null {
  const me = npcOf(draft, id) as Npc;
  const mine = partyOf(draft, id);
  const theirs = partyOf(draft, otherId);
  const isForKin = areKin(me, otherId);
  // Nobody but partners and family joins the player's group without a word to the player.
  const isPlayers = [...mine, ...theirs].some((member) => draft.contestants[member]?.mind === null);
  if (isPlayers && !isForKin) return null;
  if (isForKin ? wereTurnedAway(draft, id, [otherId]) : mine.some((member) => wereTurnedAway(draft, member, theirs))) return null;
  const { isYes, reasons } = weighJoining(me, theirs.map((member) => someone(draft, member)), draft.time);
  if (!isYes) {
    keepAway(draft, id, otherId, reasons);
    return null;
  }
  const { maxGroup } = RULES;
  if (mine.length + theirs.length <= maxGroup) return { mine, theirs, reasons };

  // Some leave their group for the one they came for, and relatives do so for each other.
  const isLeavingForThem = wants(me.mind, 'find') && targetOf(me.mind) === otherId;
  if (mine.length > 1 && theirs.length < maxGroup && (isLeavingForThem || isForKin)) return { mine: [id], theirs, reasons };
  if (!isForKin) return null;
  const alone = weighJoining(me, [someone(draft, otherId)], draft.time);
  if (!alone.isYes) return null;
  return { mine: mine.length === maxGroup ? [id] : mine, theirs: [otherId], reasons: alone.reasons };
}

/** Whether any of these people have turned someone down not long ago. */
function wereTurnedAway(
  { contestants, time }: GameState,
  id: ContestantId,
  by: readonly ContestantId[],
): boolean {
  const since = time - hoursToTicks(RULES.askEveryHours);
  const mind = contestants[id]?.mind;
  return !!mind && by.some((who) => lastTime(mind, 'turned-away', who) > since);
}

/** An NPC has spoken to another who had not noticed them. Null if that one is calm about it. */
function startle(draft: DraftState, id: ContestantId, otherId: ContestantId, wasAsleep: boolean, fight: Fights): GameEvent[] | null {
  const by = draft.contestants[id] as Contestant;
  const isWithKin = kinAmong(draft, otherId, id) !== null;
  const reaction = weighReaction(npcOf(draft, otherId) as Npc, { by, how: 'startled', wasAsleep, isWithKin }, draft.time);
  if (reaction.reaction === 'calms-down') return null;
  recordReaction(draft, otherId, id, reaction);
  if (reaction.reaction === 'runs') runFrom(draft, otherId, id);
  if (reaction.reaction !== 'raises-weapon') return [];
  // The other has come to talk, and backs away unless it comes to blows.
  const verdict = weighAttacking(draft, npcOf(draft, otherId) as Npc, by);
  if (!verdict.isYes) return [];
  record(draft, otherId, 'attacked', [id], verdict.reasons);
  return fight(draft, otherId, id, false);
}

/** The reasons of all who are awake to travel together, or null if one of them refuses. Wakes those who decide. */
function askEveryone(draft: DraftState, id: ContestantId, { mine, theirs, reasons: wish }: Proposal): Map<ContestantId, readonly Reason[]> | null {
  const deciding = kinDeciding(draft, mine, theirs);
  for (const member of deciding) {
    draft.contestants[member] = wake(someone(draft, member), draft.time).contestant;
  }
  const reasons = new Map([[id, wish]]);
  for (const member of [...theirs, ...mine]) {
    const npc = npcOf(draft, member);
    if (member === id || !npc || isAsleep(npc)) continue;
    const [side, newcomers] = theirs.includes(member) ? [theirs, mine] : [mine, theirs];
    for (const newcomer of newcomers) impress(draft, member, newcomer);
    if (deciding.length > 0 && !deciding.includes(member)) {
      const decider = deciding.find((one) => side.includes(one)) as ContestantId;
      reasons.set(member, [because('up-to-companion', decider)]);
      continue;
    }
    const verdict = weighJoining(npcOf(draft, member) as Npc, newcomers.map((one) => someone(draft, one)), draft.time);
    if (!verdict.isYes) {
      record(draft, member, 'refused', newcomers, verdict.reasons);
      if (side === theirs) undergo(draft, id, 'turned-away', member);
      return null;
    }
    reasons.set(member, verdict.reasons);
  }
  return reasons;
}

/** Members with a partner or relative on the other side. They decide for their side. */
function kinDeciding(draft: DraftState, mine: readonly ContestantId[], theirs: readonly ContestantId[]): ContestantId[] {
  const kinOf = (side: readonly ContestantId[], others: readonly ContestantId[]) =>
    side.filter((member) => others.some((one) => areKin(someone(draft, member), one)));
  return [...kinOf(mine, theirs), ...kinOf(theirs, mine)];
}
