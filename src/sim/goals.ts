import { appearanceOf } from './appearance.ts';
import { learnAlive } from './awareness.ts';
import { clockAt, hoursToTicks } from './clock.ts';
import { isAlive } from './condition.ts';
import { CONFIG } from './config.ts';
import { GOAL_TEXTS } from './dialogue/goals.ts';
import type { GoalDeed } from './dialogue/types.ts';
import { fromFeelings, isAsleep, npcOf, type Npc } from './factors.ts';
import { areaOf, knowledgeOf, lastPlaceOf, looksOf, relationFor, relationOf, soughtBy, whatBecameOf, whenOf, WORDS } from './facts.ts';
import { isFondOf } from './feelings.ts';
import { areCompanions, companionsOf, partyOf, record, updateMind } from './groups.ts';
import { because, fromTrait, judge } from './judge.ts';
import { changeGoal, undergo } from './lives.ts';
import { distance, quadrantAt } from './map.ts';
import { isWalledOff } from './noticing.ts';
import {
  answerOf,
  couldBe,
  goalAbout,
  goalFrom,
  isKnown,
  isKnownDead,
  isNamed,
  isOpen,
  isReadOut,
  isWithPlayer,
  newsOf,
  personIn,
} from './player-goals.ts';
import { impress } from './social/impressions.ts';
import { joinUp, weighBeingFound, weighJoining } from './social/joining.ts';
import { leave, weighStaying } from './social/leaving.ts';
import type {
  Contestant,
  ContestantId,
  DraftState,
  GameEvent,
  GameState,
  GoalClue,
  GoalEnding,
  GoalEndingKind,
  GoalNews,
  GoalView,
  PlayerGoal,
  Position,
  Ticks,
} from './types.ts';
import { isAtBase } from './violence.ts';

/**
 * What the player takes on for others, and how it moves on. Nothing here makes anything happen to
 * the person sought: it only follows what takes place in the run, as far as the player knows of it,
 * and has people react to what the player tells them.
 */

const RULES = CONFIG.goals;

/** `T` without `K`, for each member of a union by itself. */
type Without<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;

const goalIn = (state: GameState, id: number): PlayerGoal => state.goals[id] as PlayerGoal;

function update(draft: DraftState, id: number, changes: Partial<PlayerGoal>): PlayerGoal {
  draft.goals = draft.goals.map((goal) => (goal.id === id ? { ...goal, ...changes } : goal));
  return goalIn(draft, id);
}

const addClue = (draft: DraftState, id: number, clue: Without<GoalClue, 'isTold'>): PlayerGoal =>
  update(draft, id, { clues: [...goalIn(draft, id).clues, { ...clue, isTold: false } as GoalClue] });

// Words

type TextId = keyof typeof GOAL_TEXTS;
interface About {
  position?: Position;
  time?: Ticks;
}

function textFor(state: GameState, goal: PlayerGoal, text: TextId, { position, time }: About = {}): string {
  const [asker, sought] = [personIn(state, goal.asker), personIn(state, goal.target)];
  const words: Readonly<Record<string, string | undefined>> = {
    asker: asker.name.given,
    askerHe: WORDS[asker.sex].they,
    sought: sought.name.given,
    soughtHe: WORDS[sought.sex].they,
    soughtHim: WORDS[sought.sex].them,
    relation: relationFor(relationOf(asker, sought), WORDS[asker.sex].their, WORDS[asker.sex].they),
    looks: looksOf(goal.told),
    area: position && areaOf(position),
    when: time === undefined ? undefined : whenOf(time, state.time),
    until: time === undefined ? undefined : String(clockAt(time).day),
  };
  return GOAL_TEXTS[text].replace(/\{(\w+)\}/g, (gap, slot: string) => {
    const word = words[slot.charAt(0).toLowerCase() + slot.slice(1)];
    if (word === undefined) throw new Error(`Nothing to fill ${gap} with in: ${GOAL_TEXTS[text]}`);
    return /^[A-Z]/.test(slot) ? word.charAt(0).toUpperCase() + word.slice(1) : word;
  });
}

function textOfClue(state: GameState, goal: PlayerGoal, clue: GoalClue): string {
  const text = clue.type === 'answer' ? clue.answer : clue.type !== 'dead' ? clue.type : clue.how === 'told' ? 'told-dead-by-asker' : clue.how;
  return textFor(state, goal, text, clue);
}

function textOfEnding(state: GameState, goal: PlayerGoal, { how }: GoalEnding): string {
  return textFor(state, goal, how === 'reunited' && answerOf(goal) === 'unwilling' ? 'reunited-unwilling' : how);
}

/** Every goal the player has had, oldest first. */
export function goalsView(state: GameState): GoalView[] {
  const { playerId, contestants } = state;
  if (contestants[playerId]?.mind) return [];
  return state.goals.map((goal) => {
    const [asker, sought] = [personIn(state, goal.asker), personIn(state, goal.target)];
    const { told, waits, ending } = goal;
    const isSure = isKnown(state, goal);
    return {
      id: goal.id,
      kind: goal.kind,
      status: ending?.status ?? 'open',
      title: textFor(state, goal, 'title'),
      asker: { id: asker.id, name: asker.name.given, ...appearanceOf(asker), isWithYou: areCompanions(state, asker.id, playerId) },
      sought: {
        id: isSure ? sought.id : null,
        name: sought.name.given,
        relation: relationFor(relationOf(asker, sought), WORDS[asker.sex].their, WORDS[asker.sex].they),
        sex: told.sex,
        apparentAge: told.apparentAge,
        isWithYou: isSure && areCompanions(state, sought.id, playerId),
      },
      takenAt: goal.takenAt,
      told: [
        textFor(state, goal, 'told'),
        told.lastSeen ? textFor(state, goal, 'last-seen', told.lastSeen) : textFor(state, goal, 'not-seen'),
        ...(waits ? [textFor(state, goal, 'waits', { position: waits.position, time: waits.until })] : []),
      ],
      known: goal.clues.map((clue) => ({ time: clue.time, text: textOfClue(state, goal, clue) })),
      ending: ending && { how: ending.how, time: ending.time, text: textOfEnding(state, goal, ending) },
    };
  });
}

const tell = (draft: DraftState, goal: PlayerGoal, what: Extract<GameEvent, { type: 'goal' }>['what'], text: string): GameEvent =>
  ({ type: 'goal', contestantId: draft.playerId, goalId: goal.id, what, text });

/** Tell the player what they have just found out. */
const tellClue = (draft: DraftState, id: number): GameEvent => {
  const goal = goalIn(draft, id);
  return tell(draft, goal, 'progress', textOfClue(draft, goal, goal.clues.at(-1) as GoalClue));
};

const STATUS: Readonly<Record<GoalEndingKind, GoalEnding['status']>> = {
  reunited: 'fulfilled',
  'told-alive': 'fulfilled',
  'told-unwilling': 'fulfilled',
  'told-dead': 'fulfilled',
  'found-alone': 'fulfilled',
  confessed: 'failed',
  'died-first': 'failed',
  'asker-died': 'failed',
  dropped: 'dropped',
};

function finish(draft: DraftState, id: number, how: GoalEndingKind, reaction: GoalEnding['reaction'] = null): GameEvent {
  const ending = { status: STATUS[how], how, time: draft.time, reaction };
  const goal = update(draft, id, { ending });
  return tell(draft, goal, ending.status, textOfEnding(draft, goal, ending));
}

// In a conversation

/** What a line does about a goal. The talk is about that goal from then on. */
export function actOnGoal(draft: DraftState, id: ContestantId, deed: Exclude<GoalDeed, 'ask-missing' | 'tell-death' | 'tell-sighting'>): { goal: number; events: GameEvent[] } {
  const talk = draft.encounter?.talk ?? null;
  if (deed === 'take-goal') return takeOn(draft, id);
  const goal = (deed === 'tell-wanted' || deed === 'tell-where' ? goalAbout(draft, id, talk) : goalFrom(draft, id, talk)) as PlayerGoal;
  const events = ((): GameEvent[] => {
    switch (deed) {
      case 'raise-goal':
        return hearOut(draft, goal);
      case 'ask-to-wait':
        return askToWait(draft, goal);
      case 'tell-word':
        return bringWord(draft, goal, newsOf(draft, goal).news);
      case 'tell-met':
        return bringWord(draft, goal, 'met');
      case 'tell-alive':
        return tellAlive(draft, goal);
      case 'settle-goal': {
        const how = whatBecameOf(draft, npcOf(draft, id) as Npc, goal.target) === 'found' ? 'found-alone' : 'died-first';
        return [finish(draft, goal.id, how, takeIn(draft, goal, how === 'found-alone' ? 'met' : 'known-dead'))];
      }
      case 'drop-goal': {
        const dropped = isOpen(goal) ? dropGoal(draft, goal.id) : [];
        const reaction = takeIn(draft, goal, 'given-up');
        update(draft, goal.id, { ending: { ...(goalIn(draft, goal.id).ending as GoalEnding), reaction } });
        return dropped;
      }
      case 'tell-wanted':
        return tellSought(draft, goal, id);
      case 'tell-where':
        return sayWhere(draft, goal);
    }
  })();
  return { goal: goal.id, events };
}

/** The player promises to find the person that someone is seeking. They give each other's names. */
export function takeOn(draft: DraftState, askerId: ContestantId): { goal: number; events: GameEvent[] } {
  const { playerId, time } = draft;
  const asker = npcOf(draft, askerId) as Npc;
  const sought = soughtBy(draft, asker) as Contestant;
  draft.acquaintances = [...draft.acquaintances.filter((one) => one.id !== askerId), { id: askerId, isNamed: true }];
  const goal: PlayerGoal = {
    id: draft.goals.length,
    kind: 'find',
    asker: askerId,
    takenAt: time,
    position: asker.position,
    ending: null,
    target: sought.id,
    told: { ...appearanceOf(sought), lastSeen: lastPlaceOf(draft, asker, sought.id) },
    waits: null,
    clues: [],
    ruledOut: [],
    followed: { time, heard: draft.heard.length },
    isReunion: false,
  };
  draft.goals = [...draft.goals, goal];
  update(draft, goal.id, { clues: thinkBack(draft, goal) });
  record(draft, askerId, 'asked-to-look', [playerId, sought.id], [{ type: 'goal', goal: 'protect', target: sought.id }]);
  record(draft, playerId, 'promised-to-look', [askerId, sought.id]);
  return { goal: goal.id, events: [tell(draft, goal, 'taken', textFor(draft, goal, 'taken'))] };
}

/** What the player knows already that could be about the person described to them. */
function thinkBack(state: GameState, goal: PlayerGoal): GoalClue[] {
  const { playerId, time } = state;
  if (isNamed(state, goal.target)) {
    const known = knowledgeOf(state, goal.target);
    return known ? [{ type: 'met', isTold: false, position: known.position, time: known.time }] : [];
  }
  const clues: GoalClue[] = [];
  const add = (clue: Without<GoalClue, 'isTold'>) => void clues.push({ ...clue, isTold: false } as GoalClue);
  const isSeen = new Set<ContestantId>();
  for (const { between: [a, b], noticedBy, position, time: when } of [...state.contacts].reverse()) {
    const who = a === playerId ? b : a;
    if (isSeen.size >= RULES.sightingsRecalled) break;
    if ((a !== playerId && b !== playerId) || !noticedBy.includes(playerId) || isSeen.has(who)) continue;
    if (isAtBase(state, position) || !couldBe(state, goal, who) || personIn(state, who).death?.by === playerId) continue;
    isSeen.add(who);
    add({ type: 'fits', who, position, time: when });
  }
  for (const { who, from, position, time: when } of state.heard) {
    if (from !== goal.asker && fitsLooks(state, goal, who)) add({ type: 'heard', position, time: when });
  }
  for (const { id, death, position } of state.contestants) {
    if (death?.by === playerId && couldBe(state, goal, id)) add({ type: 'killed-someone', who: id, position, time: death.time });
  }
  return clues.filter((clue) => clue.time <= time).sort((a, b) => a.time - b.time);
}

function fitsLooks(state: GameState, { told }: PlayerGoal, id: ContestantId): boolean {
  const { sex, apparentAge } = appearanceOf(personIn(state, id));
  return sex === told.sex && apparentAge === told.apparentAge;
}

/** They may know more by now than the player does. */
function hearOut(draft: DraftState, goal: PlayerGoal): GameEvent[] {
  const { id, asker, target } = goal;
  if (!isOpen(goal) || isKnownDead(goal) || isAlive(personIn(draft, target))) return [];
  if (whatBecameOf(draft, npcOf(draft, asker) as Npc, target) !== 'dead') return [];
  addClue(draft, id, { type: 'dead', how: 'told', position: personIn(draft, asker).position, time: draft.time });
  return [tellClue(draft, id)];
}

/** Whether someone can sit still until the player comes back. */
function askToWait(draft: DraftState, goal: PlayerGoal): GameEvent[] {
  const { playerId, time } = draft;
  const me = npcOf(draft, goal.asker) as Npc;
  const { ready, calmPercent, trustingPercent } = RULES.wait;
  const { isYes, reasons } = judge([
    { points: ready, reason: because('no-harm-in-it', playerId) },
    ...fromFeelings(me, [personIn(draft, playerId)], time),
    fromTrait(me.mind, 'calm', calmPercent),
    fromTrait(me.mind, 'trusting', trustingPercent),
  ]);
  record(draft, me.id, isYes ? 'agreed-to-wait' : 'would-not-wait', [playerId, goal.target], reasons);
  if (!isYes) return [];
  const waiting = { position: me.position, until: time + hoursToTicks(RULES.waitHours) };
  updateMind(draft, me.id, (mind) => ({ ...mind, waiting }));
  const after = update(draft, goal.id, { waits: waiting });
  return [tell(draft, after, 'progress', textFor(draft, after, 'waits', { position: waiting.position, time: waiting.until }))];
}

/** Tell the one who asked what the player has found out. */
function bringWord(draft: DraftState, goal: PlayerGoal, news: GoalNews): GameEvent[] {
  const { id, asker, target, clues } = goal;
  if (news === 'nothing') return [];
  const isCompanion = areCompanions(draft, asker, draft.playerId);
  const { position } = news === 'met' ? (clues.findLast(({ type }) => type === 'met') ?? newsOf(draft, goal)) : newsOf(draft, goal);
  record(draft, draft.playerId, 'brought-word', [asker, target], [], { news });
  update(draft, id, { clues: clues.map((clue) => ({ ...clue, isTold: true })) });
  if (news !== 'unwilling' && news !== 'dead' && news !== 'killed' && position) pointTo(draft, asker, position);
  switch (news) {
    case 'killed':
    case 'dead': {
      undergo(draft, asker, 'death', target, { how: 'told' });
      const reaction = takeIn(draft, goal, news);
      return [finish(draft, id, news === 'dead' ? 'told-dead' : 'confessed', reaction)];
    }
    case 'unwilling':
      return [finish(draft, id, 'told-unwilling', takeIn(draft, goal, news))];
    case 'met':
    case 'glad':
      // Those who travel with the player go and look together.
      return isCompanion ? [] : [finish(draft, id, 'told-alive', takeIn(draft, goal, news))];
    default:
      return [];
  }
}

/** The one who asked took them for dead, and learns that they are not. */
function tellAlive(draft: DraftState, goal: PlayerGoal): GameEvent[] {
  const { asker, target } = goal;
  learnAlive(draft, asker, target, 'told');
  if (isOpen(goal)) return bringWord(draft, goal, 'met');
  record(draft, draft.playerId, 'brought-word', [asker, target], [], { news: 'met' });
  return [];
}

/** How the one who asked takes something. They remember it, if it was the player's doing. */
function takeIn(draft: DraftState, { asker, target }: PlayerGoal, news: 'glad' | 'met' | 'unwilling' | 'dead' | 'killed' | 'given-up' | 'known-dead'): 'well' | 'badly' {
  const { playerId, time } = draft;
  const me = npcOf(draft, asker) as Npc;
  const situation = news === 'glad' || news === 'met' ? 'good-news' : news === 'given-up' ? news : news === 'known-dead' ? 'what-was-said' : 'bad-news';
  const { isYes, reasons } = judge([
    { points: RULES.news[news], reason: because(situation, situation === 'what-was-said' ? playerId : target) },
    ...fromFeelings(me, [personIn(draft, playerId)], time),
    fromTrait(me.mind, 'calm', RULES.news.calmPercent),
    fromTrait(me.mind, 'trusting', RULES.news.trustingPercent),
  ]);
  record(draft, asker, isYes ? 'took-well' : 'took-badly', [playerId, target], reasons, { news: news === 'known-dead' ? 'dead' : news });
  if (!isYes) undergo(draft, asker, 'let-down', playerId);
  else if (news !== 'given-up' && news !== 'killed') undergo(draft, asker, 'helped', playerId);
  return isYes ? 'well' : 'badly';
}

/** Have someone look in a certain area first. */
export function pointTo(draft: DraftState, id: ContestantId, position: Position): void {
  const { quadrants } = CONFIG.map;
  const wanted = quadrantAt(position);
  const looked = Array.from({ length: quadrants ** 2 }, (_, i) => ({ x: i % quadrants, y: Math.floor(i / quadrants) })).filter(
    ({ x, y }) => x !== wanted.x || y !== wanted.y,
  );
  updateMind(draft, id, (mind) => ({ ...mind, looked, waiting: null, route: '' }));
}

/** Tell someone that they are being looked for. They may be the wrong person. */
function tellSought(draft: DraftState, goal: PlayerGoal, id: ContestantId): GameEvent[] {
  if (goal.target !== id) {
    const clues = goal.clues.filter((clue) => !(clue.type === 'fits' && clue.who === id));
    update(draft, goal.id, { clues, ruledOut: [...goal.ruledOut, id] });
    return [];
  }
  const { position } = personIn(draft, id);
  makeSure(draft, goal, position);
  hearOfSeeker(draft, goalIn(draft, goal.id));
  return [tellClue(draft, goal.id)];
}

/** The player comes across the person sought and tells them, without further ado. */
export function meetSought(draft: DraftState, goalId: number, id: ContestantId): void {
  tellSought(draft, goalIn(draft, goalId), id);
}

/** The person sought learns who is looking for them. */
function hearOfSeeker(draft: DraftState, { id, asker, target }: PlayerGoal): 'glad' | 'unwilling' {
  learnAlive(draft, target, asker, 'told');
  impress(draft, target, asker);
  const { isYes, reasons } = weighBeingFound(npcOf(draft, target) as Npc, personIn(draft, asker), draft.time);
  record(draft, target, isYes ? 'glad-to-be-sought' : 'would-not-be-found', [asker, draft.playerId], reasons);
  const answer = isYes ? 'glad' : 'unwilling';
  addClue(draft, id, { type: 'answer', answer, position: personIn(draft, target).position, time: draft.time });
  return answer;
}

/** The player knows now who the person sought is, so anyone else who fitted was not them. */
function makeSure(draft: DraftState, goal: PlayerGoal, position: Position, time = draft.time): void {
  const { target, clues } = goal;
  if (!isNamed(draft, target)) {
    draft.acquaintances = [...draft.acquaintances.filter((one) => one.id !== target), { id: target, isNamed: true }];
  }
  const isPast = ({ type }: GoalClue) => type === 'fits' || type === 'killed-someone' || type === 'met';
  update(draft, goal.id, { clues: clues.filter((clue) => !isPast(clue)) });
  addClue(draft, goal.id, { type: 'met', position, time });
}

/** The person sought learns where the other was. If they care enough, they start looking as well. */
function sayWhere(draft: DraftState, goal: PlayerGoal): GameEvent[] {
  const { asker, target, position, takenAt } = goal;
  const { mind } = npcOf(draft, target) as Npc;
  const known = knowledgeOf(draft, asker);
  if (isFondOf(mind, asker, draft.time) && mind.goal.kind !== 'protect' && mind.goal.kind !== 'home') {
    changeGoal(draft, target, { kind: 'protect', target: asker }, [because('told-where', asker)]);
  }
  pointTo(draft, target, known && known.time > takenAt ? known.position : position);
  return [];
}

/** The player gives up. The one who asked only finds out when they are told. */
export function dropGoal(draft: DraftState, id: number): GameEvent[] {
  const { asker, target } = goalIn(draft, id);
  record(draft, draft.playerId, 'gave-up-looking', [asker, target]);
  return [finish(draft, id, 'dropped')];
}

// Between conversations

/**
 * Bring the player's goals up to date after a step, from what the player noticed, heard and went
 * through. `events` are those of the step.
 */
export function followGoals(draft: DraftState, events: readonly GameEvent[]): GameEvent[] {
  if (draft.outcome !== null) return [];
  const happened: GameEvent[] = [];
  for (const { id } of draft.goals) {
    if (isOpen(goalIn(draft, id))) happened.push(...follow(draft, id, events));
    if (goalIn(draft, id).isReunion && draft.encounter === null) settle(draft, id);
  }
  return happened;
}

function follow(draft: DraftState, id: number, events: readonly GameEvent[]): GameEvent[] {
  const { time, playerId } = draft;
  const { asker, target } = goalIn(draft, id);
  const player = personIn(draft, playerId);
  const killed = events.flatMap((event) => (event.type === 'you-killed' ? [event.otherId] : []));
  const seenToDie = events.flatMap((event) =>
    (event.type === 'companion' && event.what === 'died') || (event.type === 'encounter-over' && event.how === 'they-died')
      ? [event.otherId]
      : [],
  );
  const happened = [...noteNames(draft, id), ...noteSightings(draft, id)];

  if (!isKnownDead(goalIn(draft, id))) {
    const isSure = isKnown(draft, goalIn(draft, id));
    for (const who of killed) {
      if (isSure || !couldBe(draft, goalIn(draft, id), who)) continue;
      const clues = goalIn(draft, id).clues.filter((clue) => !(clue.type === 'fits' && clue.who === who));
      update(draft, id, { clues });
      addClue(draft, id, { type: 'killed-someone', who, position: personIn(draft, who).position, time });
      happened.push(tellClue(draft, id));
    }
    const how =
      isSure && killed.includes(target)
        ? 'killed'
        : isSure && seenToDie.includes(target)
          ? 'seen'
          : isReadOut(personIn(draft, target), time)
            ? 'announced'
            : null;
    if (how) {
      addClue(draft, id, { type: 'dead', how, position: player.position, time });
      happened.push(tellClue(draft, id));
    }
  }
  if (killed.includes(asker) || seenToDie.includes(asker) || isReadOut(personIn(draft, asker), time)) {
    return [...happened, finish(draft, id, 'asker-died')];
  }
  return [...happened, ...reunite(draft, id)];
}

/** Go through the people whom the player noticed, or was told of, since the last time. */
function noteSightings(draft: DraftState, id: number): GameEvent[] {
  const { playerId, time } = draft;
  const { followed, asker, target } = goalIn(draft, id);
  const happened: GameEvent[] = [];
  for (const contact of draft.contacts) {
    const { between: [a, b], noticedBy, position, time: when } = contact;
    if (when < followed.time || !noticedBy.includes(playerId) || isAtBase(draft, position)) continue;
    const who = a === playerId ? b : a;
    const goal = goalIn(draft, id);
    if (!couldBe(draft, goal, who)) continue;
    const isSure = isKnown(draft, goal);
    const earlier = goal.clues.find((clue) => (isSure ? clue.type === 'met' : clue.type === 'fits' && clue.who === who));
    if (earlier && earlier.time >= when) continue;
    update(draft, id, { clues: goal.clues.filter((clue) => clue !== earlier) });
    addClue(draft, id, isSure ? { type: 'met', position, time: when } : { type: 'fits', who, position, time: when });
    happened.push(tellClue(draft, id));
  }
  for (const { who, from, position, time: when } of draft.heard.slice(followed.heard)) {
    if (from === asker || !fitsLooks(draft, goalIn(draft, id), who)) continue;
    addClue(draft, id, { type: 'heard', position, time: when });
    happened.push(tellClue(draft, id));
  }
  // As long as they are together, the player knows where that is.
  const goal = goalIn(draft, id);
  if (isKnown(draft, goal) && isWithPlayer(draft, target)) {
    const { position } = personIn(draft, target);
    update(draft, id, { clues: goal.clues.map((clue) => (clue.type === 'met' ? { ...clue, position, time, isTold: false } : clue)) });
  }
  update(draft, id, { followed: { time, heard: draft.heard.length } });
  return happened;
}

/** Someone who fitted has given their name. */
function noteNames(draft: DraftState, id: number): GameEvent[] {
  const goal = goalIn(draft, id);
  if (isNamed(draft, goal.target) && !goal.clues.some(({ type }) => type === 'met')) {
    const known = knowledgeOf(draft, goal.target);
    makeSure(draft, goal, known?.position ?? personIn(draft, draft.playerId).position, known?.time);
    return [tellClue(draft, id)];
  }
  const others = goal.clues.flatMap((clue) =>
    'who' in clue && clue.who !== goal.target && isNamed(draft, clue.who) ? [clue.who] : [],
  );
  if (others.length > 0) {
    const clues = goal.clues.filter((clue) => !('who' in clue && others.includes(clue.who)));
    update(draft, id, { clues, ruledOut: [...goal.ruledOut, ...others] });
  }
  return [];
}

/** The two are face to face, and the player is there to see it. */
function reunite(draft: DraftState, id: number): GameEvent[] {
  const { asker, target } = goalIn(draft, id);
  const { playerId, encounter, meetings } = draft;
  const [player, a, b] = [playerId, asker, target].map((one) => personIn(draft, one)) as [Contestant, Contestant, Contestant];
  const isNear = (one: Contestant, other: Contestant) =>
    distance(one.position, other.position) <= RULES.reunionSteps && !isWalledOff(draft, one, other);
  const isThere = (one: Contestant) => {
    if (!isAlive(one) || isAsleep(one) || !isNear(one, player)) return false;
    if (encounter?.other === one.id) return encounter.stage === 'face-off' || encounter.stage === 'talk';
    return (
      areCompanions(draft, one.id, playerId) ||
      // Either the player has noticed them, or a companion who knows them well has.
      [player, a, b].some(
        ({ id: by }) =>
          (by === playerId || areCompanions(draft, by, playerId)) &&
          meetings.some(({ between, aware }) => between.includes(one.id) && between.includes(by) && aware.includes(by)),
      )
    );
  };
  if (!isThere(a) || !isThere(b) || !isNear(a, b)) return [];
  learnAlive(draft, asker, target);
  learnAlive(draft, target, asker);
  // Nobody has introduced them to the player yet, but the two know each other's names.
  if (!isKnown(draft, goalIn(draft, id))) makeSure(draft, goalIn(draft, id), b.position);
  const before = answerOf(goalIn(draft, id));
  const answer = before ?? hearOfSeeker(draft, goalIn(draft, id));
  record(draft, asker, 'found-each-other', [target, playerId]);
  undergo(draft, asker, 'helped', playerId);
  if (answer === 'glad') undergo(draft, target, 'helped', playerId);
  else if (before === 'unwilling') undergo(draft, target, 'gave-away', playerId);
  updateMind(draft, asker, (mind) => ({ ...mind, waiting: null }));
  update(draft, id, { isReunion: true });
  return [finish(draft, id, 'reunited', 'well')];
}

/** Now that they have found each other, one of them may leave the player to go with the other. */
function settle(draft: DraftState, id: number): void {
  const goal = update(draft, id, { isReunion: false });
  const { asker, target } = goal;
  const { playerId, time } = draft;
  const [a, b] = [personIn(draft, asker), personIn(draft, target)];
  if (!isAlive(a) || !isAlive(b) || areCompanions(draft, asker, target)) return;
  if (distance(a.position, b.position) > CONFIG.contact.endDistance) return;
  const mover = areCompanions(draft, target, playerId) ? target : asker;
  const other = mover === asker ? target : asker;
  if (partyOf(draft, other).length >= CONFIG.social.maxGroup) return;
  impress(draft, mover, other);
  impress(draft, other, mover);
  const [me, them] = [npcOf(draft, mover) as Npc, npcOf(draft, other) as Npc];
  if (answerOf(goal) === 'unwilling') {
    record(draft, target, 'refused', [asker], weighBeingFound(npcOf(draft, target) as Npc, personIn(draft, asker), time).reasons);
    undergo(draft, asker, 'turned-away', target);
    return;
  }
  const wish = weighJoining(me, [them], time);
  const others = companionsOf(draft, mover);
  const isTorn = others.length > 0 && weighStaying(me, others, time).score >= wish.score;
  if (!wish.isYes || isTorn) return;
  const answer = weighJoining(them, [me], time);
  if (!answer.isYes) {
    record(draft, other, 'refused', [mover], answer.reasons);
    undergo(draft, mover, 'turned-away', other);
    return;
  }
  const reasons = [because('looked-for', other), ...wish.reasons].slice(0, CONFIG.social.reasons);
  const party = partyOf(draft, other);
  leave(draft, mover, 'parted', reasons);
  joinUp(draft, party, [mover], new Map([[mover, reasons], [other, answer.reasons]]));
}
