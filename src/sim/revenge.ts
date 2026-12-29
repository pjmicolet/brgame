import { drawOwnGoal } from './character.ts';
import { hoursToTicks } from './clock.ts';
import { isAlive } from './condition.ts';
import { CONFIG } from './config.ts';
import { fromFeelings, isAsleep, npcOf, type Npc } from './factors.ts';
import { feelingToward, isFondOf } from './feelings.ts';
import { areCompanions, companionsInSight, record, updateMind } from './groups.ts';
import { because, fromTrait, judge, type Factor, type Verdict } from './judge.ts';
import { changeGoal, rethinkGoal, undergo } from './lives.ts';
import { distance, quadrantAt } from './map.ts';
import { isWalledOff, notices, showing } from './noticing.ts';
import { buildingOf } from './places.ts';
import { nextInt } from './rng.ts';
import { partyIn } from './sides.ts';
import { impress } from './social.ts';
import { weighAnswering } from './talking.ts';
import type {
  Bearing,
  Contestant,
  ContestantId,
  DraftState,
  Feeling,
  Fight,
  GameState,
  Inquiry,
  Lead,
  Position,
  Reason,
  Revenge,
  Wrong,
  WrongKind,
} from './types.ts';
import { looksNow } from './warnings.ts';
import { bestWeapon, fromHostility, isAtBase, lossOf, profileOf, refusal, situation } from './violence.ts';

/**
 * Getting even with someone: who takes it up, getting ready, finding them, and how it ends. Nobody is
 * told where the other is. What a hunter goes by is in `Mind.revenge`, and only `lookForThem` puts
 * anything there: one of four directions while the other is far off, and close by what was really seen.
 * Where they walk is decided in npc.ts, from that alone.
 */

const RULES = CONFIG.revenge;

const someone = (state: GameState, id: ContestantId): Contestant => state.contestants[id] as Contestant;
const isKin = ({ ties }: Contestant, id: ContestantId): boolean =>
  ties.some((tie) => tie.with === id && (tie.kind === 'family' || tie.kind === 'partner'));

// Taking it up

const GRAVITY: Readonly<Record<WrongKind, number>> = { 'stole-food': 0, hurt: 1, 'killed-companion': 2, 'killed-kin': 3 };

/** Whether to want revenge for something. What the other did must be in their memory already. */
export function weighRevenge(me: Npc, target: ContestantId, wrong: Wrong, now: number): Verdict {
  const { mind } = me;
  const { value, goal, outlook } = mind;
  const rules = RULES.takeUp;
  if (mind.traits.bold < RULES.timidBelow) return refusal({ type: 'trait', trait: 'bold', isHigh: false });
  const { victim } = wrong;
  const factors: Factor[] = [
    fromTrait(mind, 'bold', rules.boldPercent),
    { points: rules.values[value], reason: { type: 'value', value } },
    { points: rules.goals[goal.kind], reason: { type: 'goal', goal: goal.kind, target: goal.target } },
    { points: rules.outlook[outlook], reason: { type: 'outlook', outlook } },
    ...fromHostility(me, { id: target } as Contestant, now),
  ];
  if (victim === null) {
    factors.push(
      situation(rules.hurt, 'no-harm-in-it', target),
      situation(((wrong.harm - RULES.harmPercent) * rules.morePercent) / 100, 'badly-hurt', target),
      wrong.wasAttacked ? situation(rules.wasAttacked, 'was-attacked', target) : situation(rules.startedIt, 'started-it', target),
    );
  } else {
    const loss = isKin(me, victim) ? 'lost-kin' : 'lost-a-friend';
    const fondness = (feelingToward(mind, victim, now).affection * rules.fondPercent) / 100;
    factors.push(
      situation(rules.killed, 'no-harm-in-it', target),
      fromTrait(mind, 'loyal', rules.loyalPercent),
      situation(fondness + (loss === 'lost-kin' ? rules.kin : 0), loss, victim),
    );
  }
  return judge(factors);
}

/** Those who live for someone else have no time for it, unless it was their own partner or family. */
function mayTakeUp({ mind }: Npc, { kind }: Wrong): boolean {
  const { goal, revenge } = mind;
  if ((goal.kind === 'protect' || goal.kind === 'home') && kind !== 'killed-kin') return false;
  return !revenge || GRAVITY[kind] > GRAVITY[revenge.wrong.kind];
}

/** Make revenge for something someone's goal. */
export function takeUp(draft: DraftState, id: ContestantId, target: ContestantId, wrong: Wrong, reasons: readonly Reason[]): void {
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
  const { goal } = (npcOf(draft, id) as Npc).mind;
  const others = wrong.victim === null ? [target] : [target, wrong.victim];
  if (goal.kind === 'score' && goal.target === target) updateMind(draft, id, (mind) => ({ ...mind, revenge }));
  else changeGoal(draft, id, { kind: 'score', target }, reasons, target, revenge);
  record(draft, id, 'took-up-revenge', others, reasons, { wrong: wrong.kind });
}

/** Someone knows that `by` has killed `victim`, whom they cared about, and may want revenge. */
export function considerAvenging(draft: DraftState, id: ContestantId, victim: ContestantId, by: ContestantId, toldBy: ContestantId | null): void {
  const me = npcOf(draft, id);
  if (!me || !isAlive(someone(draft, by))) return;
  const killing = draft.killings.findLast((one) => one.victim === victim);
  const { position, time } = killing ?? { position: someone(draft, victim).position, time: draft.time };
  const kind = isKin(me, victim) ? 'killed-kin' : 'killed-companion';
  const wrong: Wrong = { kind, victim, harm: 0, wasAttacked: false, time, position, toldBy };
  if (!mayTakeUp(me, wrong)) return;
  const { isYes, reasons } = weighRevenge(me, by, wrong, draft.time);
  if (isYes) takeUp(draft, id, by, wrong, reasons);
}

/** Someone found out that `by` stole their food. */
export function avengeTheft(draft: DraftState, id: ContestantId, by: ContestantId, reason: Reason): void {
  const { position } = someone(draft, id);
  const wrong: Wrong = { kind: 'stole-food', victim: null, harm: 0, wasAttacked: false, time: draft.time, position, toldBy: null };
  if (mayTakeUp(npcOf(draft, id) as Npc, wrong)) takeUp(draft, id, by, wrong, [reason]);
}

const madePeace = ({ mind }: Npc, id: ContestantId, now: number): boolean =>
  mind.memories.some(({ kind, who, time }) => kind === 'made-peace' && who === id && time === now);

/** A fight is over. Those who came out of it badly may want revenge, and those who made peace no longer do. */
export function takeStock(draft: DraftState, fight: Fight): void {
  if (!RULES.isOn) return;
  const everyone = [...partyIn(fight, 0), ...partyIn(fight, 1)];
  for (const id of everyone) {
    const me = npcOf(draft, id);
    if (!me || !isAlive(me)) continue;
    const { goal, revenge } = me.mind;
    if (revenge && goal.target !== null && everyone.includes(goal.target)) {
      const { target } = goal;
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
  const { goal, revenge } = me.mind;
  if (revenge && goal.target === worst.by) {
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

/** Whether someone has set out after this person. */
export const isAfter = ({ goal, revenge }: Npc['mind'], id: ContestantId): boolean =>
  revenge?.stage === 'hunting' && goal.target === id;

// Ending it

/** Let go of it, for these reasons, and find something else to live for. `changeGoal` keeps the record. */
function giveUp(draft: DraftState, id: ContestantId, reasons: readonly Reason[]): void {
  const { mind } = npcOf(draft, id) as Npc;
  changeGoal(draft, id, drawOwnGoal(draft.rng, mind.traits), reasons, mind.goal.target);
}

/** Why someone gives up, or null if they go on. */
function reasonsToGiveUp({ mind, health, maxHealth }: Npc, revenge: Revenge, now: number): readonly Reason[] | null {
  const { target } = mind.goal;
  const hours = (since: number) => (now - since) / hoursToTicks(1);
  if (mind.outlook === 'give-up') return [{ type: 'outlook', outlook: mind.outlook }];
  if (revenge.setOutAt === null) return hours(revenge.since) > RULES.recoverHours ? [because('never-recovered', target)] : null;
  // An empty stomach puts it off, and only wasting away puts an end to it.
  if (mind.isStarving && health * 100 < maxHealth * RULES.wastingPercent) return [{ type: 'need', need: 'hungry' }];
  if (hours(revenge.newsAt) > RULES.noLeadHours) return [because('no-lead', target)];
  return hours(revenge.setOutAt) > RULES.huntHours ? [because('long-hunt', target)] : null;
}

// Getting ready and looking

const patch = (draft: DraftState, id: ContestantId, changes: Partial<Revenge>): void =>
  updateMind(draft, id, (mind) => (mind.revenge ? { ...mind, revenge: { ...mind.revenge, ...changes } } : mind));

const isReallyArmed = (me: Contestant): boolean => profileOf(me.items, bestWeapon(me)).damage >= RULES.realWeaponDamage;

/** The main thing someone holds against the person they are after. */
export function grudgeOf({ mind }: Npc): Reason {
  const { target } = mind.goal;
  const kinds: Record<WrongKind, readonly string[]> = {
    'stole-food': ['stole-food'],
    hurt: [],
    'killed-companion': ['killed-companion', 'killed-dear'],
    'killed-kin': ['killed-companion', 'killed-dear'],
  };
  const wrong = mind.revenge?.wrong;
  const memory = mind.memories.find(({ kind, who }) => who === target && wrong && kinds[wrong.kind].includes(kind));
  if (memory) return { type: 'memory', memory: memory.kind, of: target, time: memory.time };
  return wrong?.kind === 'hurt' ? because('badly-hurt', target) : { type: 'goal', goal: 'score', target };
}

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
    const isArming = me.mind.value !== 'no-killing' && !isReallyArmed(me);
    if (!isArming) return setOut(draft, id, []);
    return patch(draft, id, { stage: 'arming', armUntil: draft.time + hoursToTicks(RULES.armHours) });
  }
  if (revenge.stage === 'arming') {
    if (isReallyArmed(me)) return setOut(draft, id, [because('well-armed')]);
    return draft.time >= (revenge.armUntil ?? 0) ? setOut(draft, id, [because('no-weapon-found')]) : undefined;
  }
  lookForThem(draft, id);
}

function setOut(draft: DraftState, id: ContestantId, reasons: readonly Reason[]): void {
  const me = npcOf(draft, id) as Npc;
  const { goal, revenge } = me.mind;
  const { target } = goal;
  patch(draft, id, { stage: 'hunting', setOutAt: draft.time, newsAt: draft.time });
  const health = because(revenge?.wrong.kind === 'hurt' ? 'fit-again' : 'fit-enough', target);
  record(draft, id, 'set-out', [target as ContestantId], [grudgeOf(me), health, ...reasons]);
  lookForThem(draft, id);
}

/** Which way someone far off is, as one of four directions. Null if they are not that far. */
export function bearingTo(from: Position, to: Position): Bearing | null {
  const [here, there] = [quadrantAt(from), quadrantAt(to)];
  const [dx, dy] = [there.x - here.x, there.y - here.y];
  if (Math.max(Math.abs(dx), Math.abs(dy)) <= RULES.nearQuadrants) return null;
  if (Math.abs(dx) >= Math.abs(dy)) return dx > 0 ? 'east' : 'west';
  return dy > 0 ? 'south' : 'north';
}

/** The only place where a hunter gets to know anything about where the other is, apart from what others tell them. */
function lookForThem(draft: DraftState, id: ContestantId): void {
  const { position, mind } = npcOf(draft, id) as Npc;
  const { target } = mind.goal;
  if (!mind.revenge || target === null) return;
  const heading = bearingTo(position, someone(draft, target).position);
  if (heading !== mind.revenge.heading) {
    // The way round something may lead through where they are far off again, so they finish that first.
    if (heading === null) updateMind(draft, id, (current) => ({ ...current, route: '' }));
    // Which way they are now is worth more than where they were some time ago.
    const { lead, cameBy } = mind.revenge;
    patch(draft, id, { heading, cameBy: heading ?? cameBy, lead: lead && { ...lead, isChecked: true } });
  }
  if (heading !== null) return patch(draft, id, { newsAt: draft.time });
  spot(draft, id, target);
}

/** Someone out in the open can be seen from some way off, by whoever is looking for them. */
function spot(draft: DraftState, id: ContestantId, target: ContestantId): void {
  const [me, other] = [someone(draft, id), someone(draft, target)];
  const isInOpen = [me, other].every((one) => buildingOf(draft, one) === null);
  if (!isInOpen || !isAlive(other) || distance(me.position, other.position) > RULES.sightSteps) return;
  const isBetween = ({ between }: { between: readonly ContestantId[] }) => between.includes(id) && between.includes(target);
  const isAware = draft.meetings.some((meeting) => isBetween(meeting) && meeting.aware.includes(id));
  if (isAware || nextInt(draft.rng, 100) >= RULES.sightPercent || !notices(draft, me, other, showing(other))) return;
  // If they walked past each other before, they get another chance to notice each other from close by.
  draft.meetings = draft.meetings.filter((meeting) => !isBetween(meeting));
  see(draft, id, { position: other.position, time: draft.time, from: null, isChecked: false });
}

/** Take in where the other was seen, if that is news. True if it is. */
function see(draft: DraftState, id: ContestantId, lead: Lead): boolean {
  const { mind } = npcOf(draft, id) as Npc;
  const { revenge, goal } = mind;
  if (!revenge || (revenge.lead && revenge.lead.time >= lead.time && !lead.isChecked)) return false;
  const area = quadrantAt(lead.position);
  const areas = revenge.areas.filter((one) => distance(one, area) > 0);
  const spots = revenge.spots.filter((one) => distance(quadrantAt(one), area) > 0);
  updateMind(draft, id, (current) => ({ ...current, route: '' }));
  patch(draft, id, { lead, areas, spots, cameBy: null, newsAt: draft.time });
  if (lead.isChecked) return true;
  // Someone they keep in view is not news every time.
  const before = revenge.lead;
  const isSame = lead.from === null && before?.from === null && lead.time - before.time < hoursToTicks(1);
  const reason = lead.from === null ? because('seen-far-off', goal.target) : because('told-by', lead.from);
  if (!isSame) record(draft, id, 'got-lead', [goal.target as ContestantId], [reason]);
  return true;
}

/** A hunter has noticed the person they are after. */
export function noteFound(draft: DraftState, id: ContestantId, otherId: ContestantId): void {
  const me = npcOf(draft, id);
  const revenge = me?.mind.revenge;
  if (!me || !revenge || revenge.setOutAt === null || me.mind.goal.target !== otherId) return;
  const { lead } = revenge;
  const isLed = lead !== null && lead.time > revenge.wrong.time;
  const reason = !isLed ? because('searched-area', otherId) : lead.from === null ? because('seen-far-off', otherId) : because('told-by', lead.from);
  record(draft, id, 'found-target', [otherId], [reason, grudgeOf(me)]);
  patch(draft, id, { foundAt: draft.time, newsAt: draft.time, lead: { position: me.position, time: draft.time, from: null, isChecked: true } });
}

// Asking others

/** The last time someone noticed another person, not long ago. Everyone saw everyone leave the base. */
function lastSighting(state: GameState, id: ContestantId, of: ContestantId): { position: Position; time: number } | undefined {
  const since = state.time - hoursToTicks(CONFIG.encounters.newsHours);
  return state.contacts.findLast(
    ({ between, noticedBy, position, time }) =>
      noticedBy.includes(id) && between.includes(of) && time >= since && !isAtBase(state, position),
  );
}

/** Two people have met, and nobody attacked. Whoever is after someone asks, and the bereaved may learn who did it. */
export function exchangeNews(draft: DraftState, id: ContestantId, otherId: ContestantId): void {
  const other = npcOf(draft, otherId);
  if (!other || !npcOf(draft, id) || isAsleep(other)) return;
  learnWhoDidIt(draft, id, otherId);
  askAfterTarget(draft, id, otherId);
}

/** Someone is spoken to by a person whom they may not have noticed yet. */
export function beSpokenTo(draft: DraftState, id: ContestantId, by: ContestantId): Npc {
  draft.meetings = draft.meetings.map((meeting) =>
    meeting.between.includes(id) && meeting.between.includes(by) ? { ...meeting, aware: meeting.between } : meeting,
  );
  impress(draft, id, by);
  return npcOf(draft, id) as Npc;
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
  return { by, about, asked, time: state.time, position: me.position, looks: looksNow(me), heardBy };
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
    undergo(draft, id, 'death', target);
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
  if (other.mind.memories.some(({ kind, who }) => kind === 'death' && who === target)) {
    undergo(draft, id, 'death', target);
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
    const hasHeard = me.mind.memories.some(({ kind, who }) => kind === 'death' && who === victim);
    if (!hasHeard || !caredFor(draft, me, victim)) continue;
    const other = beSpokenTo(draft, otherId, id);
    if (areCompanions(draft, otherId, by) || isFondOf(other.mind, by, draft.time)) continue;
    if (!weighAnswering(other, me, 'seen', draft.time).isYes) continue;
    draft.killings = draft.killings.map((one) => (one === killing ? { ...one, knownTo: [...knownTo, id] } : one));
    undergo(draft, id, 'killed-dear', by);
    record(draft, id, 'learned-who', [otherId, by, victim], [because('told-by', otherId)]);
    considerAvenging(draft, id, victim, by, otherId);
  }
}

const caredFor = (state: GameState, me: Npc, id: ContestantId): boolean =>
  isKin(me, id) || me.ties.some((tie) => tie.with === id && tie.kind === 'friend') || isFondOf(me.mind, id, state.time);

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
    undergo(draft, id, 'death', victimId);
    if (!caredFor(draft, me, victimId)) continue;
    undergo(draft, id, 'killed-dear', by);
    considerAvenging(draft, id, victimId, by, null);
  }
}

// Having it out

/** Whether someone who refuses to kill has come to tell this person what they did. */
export function wantsToConfront(state: GameState, id: ContestantId, otherId: ContestantId): boolean {
  const mind = npcOf(state, id)?.mind;
  return mind?.value === 'no-killing' && mind.revenge?.stage === 'hunting' && mind.goal.target === otherId;
}

/** Whether someone who would kill wants to hear the player out first. They do so once. */
export function weighHearingOut(me: Npc, playerId: ContestantId): Verdict {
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
  patch(draft, id, { isConfronting: false });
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
  patch(draft, id, { isConfronting: true });
}

/** They have said what they came to say. If the other attacked them for it, it is not over. */
export function haveHadItOut(draft: DraftState, id: ContestantId): void {
  const me = npcOf(draft, id);
  const { target } = me?.mind.goal ?? {};
  if (!me?.mind.revenge?.isConfronting || target === undefined) return;
  const isAttacked = me.mind.memories.some(({ kind, who, time }) => kind === 'attacked' && who === target && time === draft.time);
  // Only those who refuse to kill leave it at that.
  if (isAttacked || !isAlive(me) || me.mind.value !== 'no-killing') patch(draft, id, { isConfronting: false });
  else giveUp(draft, id, [because('had-it-out', target)]);
}
