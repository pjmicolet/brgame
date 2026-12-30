import { hoursToTicks } from '../clock.ts';
import { isAlive } from '../condition.ts';
import { CONFIG } from '../config.ts';
import { areKin, isAsleep, type Npc, npcOf, someone } from '../factors.ts';
import { isFondOf } from '../feelings.ts';
import { areCompanions, companionsInSight, record } from '../groups.ts';
import { because } from '../judge.ts';
import { rethinkGoal, undergo } from '../lives.ts';
import { distance } from '../map.ts';
import { memoriesOf } from '../memories.ts';
import { isWalledOff } from '../noticing.ts';
import { lastSighting } from '../sightings.ts';
import { beSpokenTo } from '../social/impressions.ts';
import { weighAnswering } from '../talking.ts';
import type { ContestantId, DraftState, GameState, Inquiry, Position } from '../types.ts';
import { refusal } from '../violence.ts';
import { looksNow, passOn } from '../warnings.ts';
import { grudgeOf } from './grudge.ts';
import { see } from './leads.ts';
import { considerAvenging } from './taking-up.ts';

const RULES = CONFIG.revenge;

/** Two people have met, and nobody attacked. Whoever is after someone asks, and the bereaved may learn who did it. */
export function exchangeNews(draft: DraftState, id: ContestantId, otherId: ContestantId): void {
  const [me, other] = [npcOf(draft, id), npcOf(draft, otherId)];
  if (!me || !other || isAsleep(other) || me.isKiller || other.isKiller) return;
  learnWhoDidIt(draft, id, otherId);
  askAfterTarget(draft, id, otherId);
  passOn(draft, id, otherId);
}

/** Whether someone would ask this person about the one they are after: close by, and not again soon. */
export function wantsToAsk(state: GameState, id: ContestantId, otherId: ContestantId): boolean {
  const { goal, revenge } = (npcOf(state, id) as Npc).mind;
  const { target } = goal;
  if (revenge?.stage !== 'hunting' || revenge.heading !== null || target === null || target === otherId) return false;
  const since = state.time - hoursToTicks(RULES.askAgainHours);
  return !state.inquiries.some((one) => one.by === id && one.asked === otherId && one.about === target && one.time > since);
}

const inquiryOf = (state: GameState, by: ContestantId, asked: ContestantId, about: ContestantId): Omit<Inquiry, 'answer' | 'hasTold'> => {
  const me = someone(state, by);
  const heardBy = companionsInSight(state, asked)
    .filter((one) => one.id !== about && one.id !== by && one.id !== state.playerId && !isAsleep(one) && distance(one.position, me.position) <= CONFIG.encounters.companionRange)
    .map(({ id }) => id);
  return { by, about, asked, time: state.time, position: me.position, looks: looksNow(state, me), heardBy };
};

/** Someone asks the player about the person they are after. Until the player says something, that is no answer. */
export function askPlayer(draft: DraftState, id: ContestantId): void {
  const { playerId } = draft;
  const me = npcOf(draft, id) as Npc;
  const target = me.mind.goal.target as ContestantId;
  record(draft, id, 'asked-about', [playerId, target], [grudgeOf(me)]);
  draft.inquiries = [...draft.inquiries, { ...inquiryOf(draft, id, playerId, target), answer: 'refused', hasTold: false }];
}

/** What the player says to that. `known` is where the person is or was, or that they are dead. Null for nothing. */
export function answerHunter(draft: DraftState, id: ContestantId, known: { isDead: boolean; how: 'seen' | 'heard' | 'killed'; position: Position; time: number } | 'not-seen' | null): void {
  const { playerId } = draft;
  const target = (npcOf(draft, id) as Npc).mind.goal.target as ContestantId;
  const tell = (answer: Inquiry['answer'], hasTold: boolean) => {
    const last = draft.inquiries.findLastIndex((one) => one.by === id && one.asked === playerId);
    draft.inquiries = draft.inquiries.map((one, i) => (i === last ? { ...one, answer, hasTold } : one));
  };
  if (known === null) return record(draft, playerId, 'kept-quiet', [id, target]);
  if (known === 'not-seen') return tell('nothing', false);
  record(draft, playerId, 'brought-word', [id, target], [], { news: known.how });
  if (known.isDead) {
    undergo(draft, id, 'death', target, { how: 'told' });
    return tell('dead', true);
  }
  const isNews = see(draft, id, { position: known.position, time: known.time, from: playerId, isChecked: false });
  tell(isNews ? 'lead' : 'nothing', true);
}

function askAfterTarget(draft: DraftState, id: ContestantId, otherId: ContestantId): void {
  const me = npcOf(draft, id) as Npc;
  const { target } = me.mind.goal;
  if (target === null || !wantsToAsk(draft, id, otherId)) return;

  const other = beSpokenTo(draft, otherId, id);
  const asked = inquiryOf(draft, id, otherId, target);
  const tell = (answer: Inquiry['answer'], hasTold = false) => {
    draft.inquiries = [...draft.inquiries, { ...asked, answer, hasTold }];
  };
  record(draft, id, 'asked-about', [otherId, target], [grudgeOf(me)]);
  // Nobody gives away someone they care about, though they say nothing untrue either.
  const isLoyal = areCompanions(draft, otherId, target) || isFondOf(other.mind, target, draft.time);
  const { isYes, reasons } = isLoyal ? refusal(because('cares-about', target)) : weighAnswering(other, me, 'seen', draft.time);
  if (!isYes) {
    record(draft, otherId, 'kept-quiet', [id], reasons);
    return tell('refused');
  }
  if (memoriesOf(other.mind).some(({ kind, who }) => kind === 'death' && who === target)) {
    undergo(draft, id, 'death', target, { how: 'told' });
    return tell('dead');
  }
  const seen = lastSighting(draft, otherId, target);
  const isNews = seen !== undefined && see(draft, id, { position: seen.position, time: seen.time, from: otherId, isChecked: false });
  tell(isNews ? 'lead' : 'nothing', seen !== undefined);
}

/** Someone who lost a person they cared about, and has not heard who did it, meets one who knows. */
function learnWhoDidIt(draft: DraftState, id: ContestantId, otherId: ContestantId): void {
  for (const killing of draft.killings) {
    const { victim, by, knownTo } = killing;
    if (by === otherId || by === id || knownTo.includes(id) || !knownTo.includes(otherId)) continue;
    const me = npcOf(draft, id) as Npc;
    const hasHeard = memoriesOf(me.mind).some(({ kind, who }) => kind === 'death' && who === victim);
    if (!hasHeard || !caredFor(draft, me, victim)) continue;
    const other = beSpokenTo(draft, otherId, id);
    if (areCompanions(draft, otherId, by) || isFondOf(other.mind, by, draft.time)) continue;
    if (!weighAnswering(other, me, 'seen', draft.time).isYes) continue;
    draft.killings = draft.killings.map((one) => (one === killing ? { ...one, knownTo: [...knownTo, id] } : one));
    undergo(draft, id, 'killed-dear', by, { to: victim, how: 'told' });
    record(draft, id, 'learned-who', [otherId, by, victim], [because('told-by', otherId)]);
    considerAvenging(draft, id, victim, by, otherId);
  }
}

const caredFor = (state: GameState, me: Npc, id: ContestantId): boolean =>
  areKin(me, id) || me.ties.some((tie) => tie.with === id && tie.kind === 'friend') || isFondOf(me.mind, id, state.time);

/**
 * Someone is about to be killed. Whoever sees it knows who did it from here on: `companions` are those
 * who were with them, and have been told of it already.
 */
export function witnessKilling(draft: DraftState, victimId: ContestantId, by: ContestantId, companions: readonly ContestantId[]): void {
  if (!RULES.isOn) return companions.forEach((id) => rethinkGoal(draft, id, 'killed-companion', by));
  const victim = someone(draft, victimId);
  const bystanders = draft.contestants.filter(
    (one) =>
      one.id !== victimId &&
      one.id !== by &&
      !companions.includes(one.id) &&
      isAlive(one) &&
      !isAsleep(one) &&
      distance(one.position, victim.position) <= CONFIG.social.sight &&
      !isWalledOff(draft, one, victim) &&
      draft.meetings.some(({ between, aware }) => between.includes(one.id) && between.includes(victimId) && aware.includes(one.id)),
  ).map(({ id }) => id);
  const knownTo = [by, ...companions, ...bystanders];
  draft.killings = [...draft.killings, { victim: victimId, by, time: draft.time, position: victim.position, knownTo }];
  for (const id of companions) considerAvenging(draft, id, victimId, by, null);
  for (const id of bystanders) {
    const me = npcOf(draft, id);
    if (!me) continue;
    undergo(draft, id, 'death', victimId, { how: 'saw' });
    if (!caredFor(draft, me, victimId)) continue;
    undergo(draft, id, 'killed-dear', by, { to: victimId, how: 'saw' });
    considerAvenging(draft, id, victimId, by, null);
  }
}
