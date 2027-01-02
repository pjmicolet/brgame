import { appearanceOf, conditionOf } from './appearance.ts';
import { clockAt, hoursToTicks } from './clock.ts';
import { isAlive } from './condition.ts';
import { CONFIG } from './config.ts';
import { newTalk, nodeOf } from './conversation.ts';
import { ACCUSATIONS, AGAIN } from './dialogue/hunter.ts';
import { targetOf, wants } from './own-goals.ts';
import type { Facts, Level, Manner, Says, VariedSays, When } from './dialogue/types.ts';
import { CALLS_OUT, WARNINGS } from './dialogue/warnings.ts';
import { foodOf, isHungry, npcOf, type Npc } from './factors.ts';
import { feelingToward, recentDeath, suspects } from './feelings.ts';
import { areCompanions, companionsInSight, companionsOf, partyOf } from './groups.ts';
import { qualityOf, refusesToKill } from './qualities.ts';
import { distance, quadrantAt } from './map.ts';
import { isBelievedAlive, lastTime, memoriesOfKind } from './memories.ts';
import { hasRelented, isCagey } from './plotting.ts';
import { goalAbout, goalFrom, goalToAskAbout, answerOf, isKnown, isReadOut, lastSeenBy, newsOf, personIn } from './player-goals.ts';
import { wantsToAsk } from './revenge/asking.ts';
import { earlierAnswer } from './revenge/earlier-talks.ts';
import { weighStaying } from './social/leaving.ts';
import type {
  AccusationDetails,
  Contestant,
  ContestantId,
  GameState,
  ItemType,
  PlayerGoal,
  Position,
  Quality,
  Reason,
  Talk,
  TalkRecord,
  Ticks,
  Warning,
  Wrong,
} from './types.ts';
import { isAtBase, weaponSeenOn } from './violence.ts';
import { admissionOf, testimonyOf } from './warnings.ts';

/** What is true when two people talk, for conditions in dialogue, and the words that go into gaps. */

const RULES = CONFIG.encounters.conversation;

const QUALITIES = ['empathy', 'aggression', 'determinism', 'temptation', 'honesty'] as const satisfies readonly Quality[];

const playerIn = (state: GameState): Contestant => state.contestants[state.playerId] as Contestant;

const levelOf = (value: number, { low, high }: { low: number; high: number }): Level =>
  value <= low ? 'low' : value >= high ? 'high' : 'middle';

/** How someone comes across. It follows from who they are, and from whom they have lost. */
export function mannerOf({ mind }: Pick<Npc, 'mind'>, now: Ticks): Manner {
  const { frightened, hard, friendly } = RULES.manners;
  if (mind.outlook === 'give-up' || recentDeath(mind, now)) return 'grieving';
  const [aggression, empathy] = [qualityOf(mind, 'aggression'), qualityOf(mind, 'empathy')];
  if (aggression < frightened.belowAggression) return 'frightened';
  if (aggression >= hard.fromAggression && empathy < hard.belowEmpathy) return 'hard';
  if (empathy >= friendly.fromEmpathy) return 'friendly';
  return 'plain';
}

/** Whom they want to find, if that person is alive as far as they know and not with them. */
export function soughtBy(state: GameState, me: Npc): Contestant | null {
  const target = targetOf(me.mind);
  if (!wants(me.mind, 'find') || target === null || !isBelievedAlive(me.mind, target)) return null;
  return areCompanions(state, me.id, target) ? null : (state.contestants[target] as Contestant);
}

export interface Whereabouts {
  how: 'seen' | 'heard' | 'with-you' | 'killed';
  position: Position;
  time: Ticks;
}

/** What the player really knows of someone: from having noticed them, or from what others said. */
export function knowledgeOf(state: GameState, id: ContestantId): Whereabouts | null {
  const { playerId } = state;
  const person = state.contestants[id] as Contestant;
  const { position, death } = person;
  if (death?.by === playerId) return { how: 'killed', position, time: death.time };
  if (areCompanions(state, id, playerId)) {
    const isHere = isAlive(person) && distance(position, playerIn(state).position) <= CONFIG.social.sight;
    if (isHere) return { how: 'with-you', position, time: state.time };
  }
  const seen = state.contacts.findLast(
    ({ between, noticedBy, position: at }) =>
      // Everyone saw everyone leave.
      between.includes(id) && noticedBy.includes(playerId) && !isAtBase(state, at),
  );
  const heard = state.heard.findLast(({ who }) => who === id);
  if (seen && (!heard || seen.time >= heard.time)) return { how: 'seen', position: seen.position, time: seen.time };
  return heard ? { how: 'heard', position: heard.position, time: heard.time } : null;
}

/** Whether the player has killed, and whether each of those attacked first. */
export function killsOf({ fights, playerId }: GameState): Facts['youKilled'] {
  const won = fights.filter(({ end, by }) => end === 'death' && by === playerId);
  if (won.length === 0) return 'nobody';
  return won.every(({ between: [attacker] }) => attacker !== playerId) ? 'attackers' : 'others';
}

/** What the goals that the player has taken on have to do with this person. */
function goalFactsOf(
  state: GameState,
  me: Npc,
  sought: Contestant | null,
  talk: Talk | null,
): Pick<Facts, 'soughtDead' | 'soughtLast' | 'helping' | 'missing' | 'mournsLiving' | 'word' | 'reaction' | 'waiting' | 'wanted' | 'found' | 'reunited' | 'searching'> {
  const mine = goalFrom(state, me.id, talk);
  const about = goalAbout(state, me.id, talk);
  const isTold = about !== null && (about.ruledOut.includes(me.id) || answerOf(about) !== null);
  return {
    soughtDead: sought !== null && isReadOut(sought, state.time),
    soughtLast: sought && lastPlaceOf(state, me, sought.id) ? 'known' : 'unknown',
    helping: mine ? helpingWith(mine) : 'none',
    missing: mine ? whatBecameOf(state, me, mine.target) : 'none',
    mournsLiving: mine !== null && !isBelievedAlive(me.mind, mine.target) && isAlive(personIn(state, mine.target)),
    word: mine?.ending === null ? newsOf(state, mine).news : 'nothing',
    reaction: mine?.ending?.reaction ?? 'none',
    waiting: me.mind.waiting !== null,
    wanted: !about || isTold ? 'no' : isKnown(state, about) ? 'known' : 'maybe',
    found: !about || !isTold ? 'none' : about.ruledOut.includes(me.id) ? 'wrong-person' : (answerOf(about) ?? 'none'),
    reunited: reunionOf(state, me.id),
    searching: goalToAskAbout(state, me.id) !== null,
  };
}

function reunionOf(state: GameState, id: ContestantId): Facts['reunited'] {
  const goal = state.goals.findLast(({ ending, asker, target }) => ending?.how === 'reunited' && (asker === id || target === id));
  if (!goal) return 'no';
  return goal.target === id && answerOf(goal) === 'unwilling' ? 'unwilling' : 'glad';
}

function helpingWith({ ending }: PlayerGoal): Facts['helping'] {
  if (!ending) return 'open';
  return ending.status === 'dropped' && ending.reaction === null ? 'dropped' : 'over';
}

/** What the one who asked knows of the person themselves. */
export function whatBecameOf(state: GameState, me: Npc, target: ContestantId): 'looking' | 'dead' | 'found' {
  if (!isBelievedAlive(me.mind, target)) return 'dead';
  return areCompanions(state, me.id, target) ? 'found' : 'looking';
}

export const lastPlaceOf = (state: GameState, me: Npc, target: ContestantId) =>
  lastSeenBy(state, me.id, target, (at) => isAtBase(state, at));

const aboutOf = (reason: Reason | null): Facts['about'] => {
  if (reason === null) return 'none';
  if (reason.type === 'need') return 'food';
  if (reason.type === 'situation' && reason.situation === 'has-more-food') return 'unequal';
  if (reason.type === 'situation' && reason.situation === 'was-threatened') return 'threats';
  if (reason.type === 'situation' && reason.situation === 'days-running-out') return 'days';
  if (reason.type === 'situation' && (reason.situation === 'looked-for' || reason.situation === 'familiar-face')) return 'someone';
  return reason.type === 'situation' && reason.situation === 'slowed-down' ? 'slow' : 'other';
};

/**
 * Whether asking them to join now would be insisting, and whether they have told the player to stop.
 * A fair wait makes it an ordinary question again, and so does a real change.
 */
export function insistenceWith(state: GameState, id: ContestantId): { isInsisting: boolean; isWarned: boolean } {
  const fresh = { isInsisting: false, isWarned: false };
  const answers = state.talks.filter((one) => one.with === id && (one.then !== undefined || one.outcome === 'joins'));
  const last = answers.at(-1);
  if (!last?.then) return fresh;
  // However often they were asked since, what counts is what they said to a fair question.
  const first = answers.findLast(({ insisted }) => insisted === undefined);
  const hours = RULES.askAgainHours[first?.outcome === 'not-yet' ? 'not-yet' : 'refuses'];
  if (state.time - last.time >= hoursToTicks(hours) || hasChangedSince(state, id, last)) return fresh;
  return { isInsisting: true, isWarned: last.insisted !== undefined };
}

/** The player has done something for them since they said no, or they are clearly worse off. */
function hasChangedSince(state: GameState, id: ContestantId, { then, time }: TalkRecord): boolean {
  const { history, playerId } = state;
  const answer = history.findLastIndex(
    ({ who, type, with: others }) => who === id && (type === 'refused' || type === 'put-off') && others.includes(playerId),
  );
  const isHelped = history.slice(answer + 1).some(({ who, type, with: [first, ...rest], news }) => {
    if (who === playerId) return first === id && HELP.has(type) && news !== 'killed' && news !== 'killed-someone';
    return who === id && (type === 'glad-to-be-sought' || type === 'found-each-other') && rest.includes(playerId);
  });
  const me = npcOf(state, id) as Npc;
  if (isHelped || !then) return true;
  return (
    CONDITIONS.indexOf(conditionOf(me)) > CONDITIONS.indexOf(then.condition) ||
    (isGoingHungry(me, state.time) && !then.isHungry) ||
    memoriesOfKind(me.mind, ['death']).some((death) => death.time > time) ||
    (then.crowd !== null && crowdOf(state, id) < then.crowd)
  );
}

const HELP: ReadonlySet<string> = new Set(['shared-food', 'gave-last-food', 'promised-to-look', 'brought-word']);
const CONDITIONS = ['unhurt', 'hurt', 'badly-hurt', 'barely-standing'] as const;
const isGoingHungry = (me: Npc, now: Ticks): boolean => foodOf(me) === 0 && isHungry(me, now);
const crowdOf = (state: GameState, id: ContestantId): number => partyOf(state, id).length + partyOf(state, state.playerId).length;

/** How they are as they turn the player down. */
export const stateOf = (state: GameState, id: ContestantId, isUpToOthers: boolean): NonNullable<TalkRecord['then']> => {
  const me = npcOf(state, id) as Npc;
  return { condition: conditionOf(me), isHungry: isGoingHungry(me, state.time), crowd: isUpToOthers ? crowdOf(state, id) : null };
};

/** What someone who was wronged by the player, or is after someone else, brings with them. */
function huntFactsOf(
  state: GameState,
  me: Npc,
): Pick<Facts, 'score' | 'wrong' | 'harm' | 'blame' | 'wasTold' | 'starved' | 'accused' | 'answered' | 'hunting' | 'asking' | 'prey'> {
  const { playerId } = state;
  const { revenge } = me.mind;
  const score = !wants(me.mind, 'kill') ? 'none' : targetOf(me.mind) === playerId ? 'you' : 'other';
  const wrong = score === 'you' && revenge ? revenge.wrong : null;
  const prey = preyOf(me, playerId);
  return {
    score,
    wrong: wrong?.kind ?? 'none',
    harm: wrong?.kind !== 'hurt' ? 'none' : wrong.harm >= CONFIG.revenge.graveHarmPercent ? 'grave' : 'some',
    blame: wrong ? blameFor(state, wrong) : 'unknown',
    wasTold: wrong !== null && wrong.toldBy !== null,
    starved: wrong?.kind === 'stole-food' && lastTime(me.mind, 'starving', null) > wrong.time,
    accused: state.accusations.some(({ by }) => by === me.id),
    answered: earlierAnswer(state, me),
    hunting: prey !== null,
    asking: wantsToAsk(state, me.id, playerId),
    prey: (prey !== null && knowledgeOf(state, prey)?.how) || 'unknown',
  };
}

/** Whom someone has set out after, if it is not the player. */
export const preyOf = ({ mind }: Npc, playerId: ContestantId): ContestantId | null =>
  mind.revenge?.stage === 'hunting' && targetOf(mind) !== playerId ? targetOf(mind) : null;

function blameFor({ fights, playerId }: GameState, { kind, victim, time, wasAttacked }: Wrong): Facts['blame'] {
  if (kind === 'hurt') return wasAttacked ? 'you' : 'them';
  if (victim === null) return 'unknown';
  const fight = fights.findLast(({ between, time: at, end, dead }) =>
    between[0] === victim && between[1] === playerId && at === time && (end === 'death' || dead?.includes(victim)));
  return fight ? 'victim' : 'unknown';
}

/** What they are telling the player about someone who was asking about them. */
function warningFactsOf(state: GameState, talk: Talk | null): Pick<Facts, 'warning' | 'hunterNamed' | 'hunterHurt' | 'hunterArmed' | 'hearsay' | 'warner'> {
  const warning = warningIn(state, talk);
  if (!warning) return { warning: false, hunterNamed: false, hunterHurt: false, hunterArmed: false, hearsay: false, warner: 'none' };
  const { name, condition, weapon } = warning.told;
  return {
    warning: true,
    hunterNamed: name !== null,
    hunterHurt: condition !== null,
    hunterArmed: weapon !== null,
    hearsay: warning.isHearsay === true,
    warner: warning.admitted ?? admissionOf(state, warning) ?? 'silent',
  };
}

const warningIn = ({ warnings }: GameState, talk: Talk | null): Warning | null =>
  talk?.news && talk.news !== 'refused' && talk.news.kind === 'hunter' ? (warnings[talk.news.warning] ?? null) : null;

/** Everything about someone and the player that dialogue can depend on. */
export function factsOf(state: GameState, id: ContestantId, talk: Talk | null, reason: Reason | null = null): Facts {
  const me = npcOf(state, id) as Npc;
  const { mind } = me;
  const { time, encounter, playerId } = state;
  const player = playerIn(state);
  const isHere = encounter?.other === id;
  const feelings = feelingToward(mind, playerId, time);
  const levels = Object.fromEntries(
    QUALITIES.map((quality) => [quality, levelOf(qualityOf(mind, quality), RULES.traits)]),
  ) as Record<Quality, Level>;
  const { day, isNight } = clockAt(time);
  const known = state.acquaintances.find((one) => one.id === id);
  const lastTalk = state.talks.findLast((one) => one.with === id);
  const sought = soughtBy(state, me);
  const ward = wants(mind, 'find') ? targetOf(mind) : null;
  const news = talk?.news ?? null;
  const companions = companionsOf(state, id).filter((one) => one.id !== playerId);
  const isCompanion = areCompanions(state, id, playerId);
  const { isInsisting, isWarned } = insistenceWith(state, id);
  return {
    ...levels,
    manner: mannerOf(me, time),
    value: mind.value,
    refusesToKill: refusesToKill(mind),
    goal: mind.goal?.kind ?? 'none',
    goalWhy: mind.goal?.why ?? 'none',
    outlook: mind.outlook,
    likes: levelOf(feelings.affection, RULES.feelings.affection),
    trusts: levelOf(feelings.trust, RULES.feelings.trust),
    fears: levelOf(feelings.fear, RULES.feelings.fear),
    health: conditionOf(me),
    hungry: isGoingHungry(me, time),
    killed: state.contestants.some(({ death }) => death?.by === id),
    company: companions.some((one) => distance(one.position, me.position) <= CONFIG.encounters.companionRange),
    seeking: sought !== null,
    guarding: ward !== null && areCompanions(state, id, ward),
    lost: recentDeath(mind, time) !== undefined,
    day,
    night: isNight,
    met: known !== undefined,
    last: lastTalk?.outcome ?? 'none',
    watched: isHere && encounter.isWatched,
    cameToTalk: isHere && encounter.cameToTalk,
    said: talk?.said.at(-1) ?? '',
    name: known?.isNamed ? 'told' : isHere && encounter.asked.includes('ask-name') ? 'refused' : 'unknown',
    news: news === null ? 'none' : news === 'refused' ? news : news.kind === 'attacker' && news.hasKilled ? 'killer' : news.kind,
    sought: (sought && knowledgeOf(state, sought.id)?.how) ?? 'unknown',
    ...goalFactsOf(state, me, sought, talk),
    insisting: isInsisting,
    warned: isWarned,
    insisted: talk?.insisted ?? 'no',
    obstacle: talk?.obstacle ?? 'none',
    ...huntFactsOf(state, me),
    ...warningFactsOf(state, talk),
    youArmed: weaponSeenOn(me, player) !== null,
    youFood: foodOf(player) > 0,
    youAlone: companionsInSight(state, playerId).length === 0,
    youHurt: conditionOf(player) !== 'unhurt',
    youKilled: killsOf(state),
    content: !isCompanion || weighStaying(me, companionsOf(state, id), time).isYes,
    leaving: mind.plan !== null,
    plotting: mind.plot !== undefined && !mind.plot.isAsked,
    hinted: mind.isHintOpen === true,
    cagey: isCagey(mind, time),
    relented: hasRelented(mind, playerId),
    leftAsleep: lastTime(mind, 'left-asleep', playerId) > (lastTalk?.time ?? Number.NEGATIVE_INFINITY),
    wary: suspects(mind, playerId),
    about: aboutOf(reason),
  };
}

/** Whether every part of a condition holds. */
export function applies(when: When | undefined, facts: Facts): boolean {
  return Object.entries(when ?? {}).every(([key, wanted]) => {
    const fact = facts[key as keyof Facts];
    if (Array.isArray(wanted)) return wanted.includes(fact);
    if (typeof wanted !== 'object') return fact === wanted;
    const { from = 1, to = CONFIG.run.days } = wanted as { from?: number; to?: number };
    return facts.day >= from && facts.day <= to;
  });
}

/** Of those that apply, the one with the most conditions, or else the first of them. */
export function bestFit<T extends { readonly if?: When }>(options: readonly T[], facts: Facts): T | null {
  const conditions = ({ if: when }: T) => Object.keys(when ?? {}).length;
  return options
    .filter((option) => applies(option.if, facts))
    .reduce<T | null>((best, option) => (best === null || conditions(option) > conditions(best) ? option : best), null);
}

// Words

export const WORDS = {
  female: { they: 'she', them: 'her', their: 'her' },
  male: { they: 'he', them: 'him', their: 'his' },
} as const;

/** What someone would call another person, such as "my sister". */
export function relationOf(me: Contestant, other: Contestant): string {
  const [woman, older] = [other.sex === 'female', other.age - me.age];
  const { min: generation } = CONFIG.cast.parentAgeGap;
  switch (me.ties.find((tie) => tie.with === other.id)?.kind) {
    case 'family':
      if (older >= generation) return woman ? 'my mother' : 'my father';
      if (older <= -generation) return woman ? 'my daughter' : 'my son';
      return woman ? 'my sister' : 'my brother';
    case 'partner':
      return woman ? 'my girlfriend' : 'my boyfriend';
    case 'friend':
      return 'my friend';
    case 'coworker':
      return 'someone I work with';
    case 'ex':
      return 'my ex';
    case 'rival':
      return 'someone I know';
    case undefined:
      // They only met here.
      return 'someone I trusted';
  }
}

/** The same as someone else would say it: `whose` is "your" to them, or "her" to others. */
export function relationFor(relation: string, whose: string, who: string): string {
  if (relation.startsWith('my ')) return relation.replace('my', whose);
  const verbs = who === 'you' ? {} : { know: 'knows', work: 'works' };
  return relation.replace(/\bI (\w+)/, (_, verb: string) => `${who} ${(verbs as Record<string, string>)[verb] ?? verb}`);
}

export const looksOf = (person: Pick<Contestant, 'sex'> & { apparentAge: number }): string =>
  `${person.sex === 'female' ? 'woman' : 'man'} of about ${person.apparentAge}`;

/** Such as "C4", as on the map. */
export const areaOf = (position: Position): string => {
  const { x, y } = quadrantAt(position);
  return `${String.fromCharCode('A'.charCodeAt(0) + x)}${y + 1}`;
};

export const whenOf = (time: Ticks, now: Ticks): string => {
  const [then, { day }] = [clockAt(time).day, clockAt(now)];
  return then === day ? 'today' : then === day - 1 ? 'yesterday' : `on day ${then}`;
};

/**
 * What can go into a gap. Null if there is nothing true to say, which `dialogue/check.ts` makes sure
 * never happens. `{Name}` with a capital starts with one.
 */
function wordFor(slot: string, state: GameState, me: Npc, talk: Talk | null): string | null {
  const { they, them, their } = WORDS[me.sex];
  const target = wants(me.mind, 'find') ? targetOf(me.mind) : null;
  const isNamed = state.acquaintances.some(({ id, isNamed: is }) => id === me.id && is);
  const other = target === null ? null : (state.contestants[target] as Contestant);
  const known = other && knowledgeOf(state, other.id);
  const news = talk?.news && talk.news !== 'refused' ? talk.news : null;
  const forGoal = goalWordFor(slot, state, me, talk);
  if (forGoal !== undefined) return forGoal;
  const forHunt = huntWordFor(slot, state, me, talk);
  if (forHunt !== undefined) return forHunt;
  switch (slot) {
    case 'they':
      return they;
    case 'them':
      return them;
    case 'their':
      return their;
    case 'who':
      return isNamed ? me.name.given : me.sex === 'female' ? 'the woman' : 'the man';
    case 'name':
      return isNamed ? me.name.given : null;
    case 'you':
      return playerIn(state).name.given;
    case 'day':
      return String(clockAt(state.time).day);
    case 'sought':
      return other && relationOf(me, other);
    case 'soughtLooks':
      return other && looksOf(appearanceOf(other));
    case 'soughtHe':
      return other && WORDS[other.sex].they;
    case 'soughtHim':
      return other && WORDS[other.sex].them;
    case 'soughtName':
      return other && other.name.given;
    case 'lastArea':
    case 'lastWhen': {
      const last = other && lastPlaceOf(state, me, other.id);
      if (!last) return null;
      return slot === 'lastArea' ? areaOf(last.position) : whenOf(last.time, state.time);
    }
    case 'seenArea':
      return known && areaOf(known.position);
    case 'seenWhen':
      return known && whenOf(known.time, state.time);
    case 'lost': {
      const who = recentDeath(me.mind, state.time)?.who;
      return who == null ? null : relationOf(me, state.contestants[who] as Contestant);
    }
    case 'yourLost': {
      // The same person, as the player would say it.
      const lost = wordFor('lost', state, me, talk);
      const who = recentDeath(me.mind, state.time)?.who;
      if (lost === null || who == null) return null;
      return lost.startsWith('my ') ? relationFor(lost, 'your', 'you') : WORDS[(state.contestants[who] as Contestant).sex].them;
    }
    case 'newsLooks':
      return news && 'sex' in news ? looksOf(news) : null;
    case 'newsHe':
      return news && 'sex' in news ? WORDS[news.sex].they : null;
    case 'newsArea':
      return news && 'position' in news ? areaOf(news.position) : null;
    case 'newsWhen':
      return news && 'time' in news ? whenOf(news.time, state.time) : null;
    default:
      return null;
  }
}

/** The words of someone who is after the player and has just told them so to their face. Null if they have not. */
function accusationWords(state: GameState, id: ContestantId): string | null {
  const mine = state.accusations.filter(({ by }) => by === id);
  const last = mine.at(-1);
  const mind = npcOf(state, id)?.mind;
  // Nothing takes any time while the two face each other.
  if (!last || last.time !== state.time || !mind?.revenge || targetOf(mind) !== state.playerId) return null;
  return (bestFit(mine.length > 1 ? AGAIN : ACCUSATIONS[last.wrong], factsOf(state, id, null)) as Says).text;
}

export function accusationOf(state: GameState, id: ContestantId): string | null {
  const words = accusationWords(state, id);
  if (words === null) return null;
  return state.accusations.findLast(({ by }) => by === id)?.text ?? fill(words, state, id, null);
}

/** What the player can make of these words. */
export function detailsOf(state: GameState, id: ContestantId): AccusationDetails {
  const words = accusationWords(state, id) ?? '';
  const wrong = npcOf(state, id)?.mind.revenge?.wrong;
  const { victim = null, position, time = 0, toldBy = null } = wrong ?? {};
  return {
    victim: victim !== null && /\{victimName\}/i.test(words) ? (state.contestants[victim] as Contestant).name.given : null,
    place: position && /\{wrongArea\}/i.test(words) ? { position, time } : null,
    wasTold: toldBy !== null && /told me/.test(words),
  };
}

const CONDITION_WORDS = { hurt: 'hurt', 'badly-hurt': 'badly hurt', 'barely-standing': 'barely able to stand' } as const;
const WEAPON_WORDS: Readonly<Partial<Record<ItemType, string>>> = {
  pistol: 'a pistol',
  automatic: 'an automatic',
  crossbow: 'a crossbow',
  axe: 'an axe',
  sickle: 'a sickle',
  knife: 'a knife',
  bat: 'a bat',
  'frying-pan': 'a frying pan',
  fork: 'a fork',
  'pot-lid': 'a pot lid',
};

/** The same for revenge: who was asking about the player, whom they are after, and what the player did. */
function huntWordFor(slot: string, state: GameState, me: Npc, talk: Talk | null): string | null | undefined {
  if (slot.startsWith('hunter')) {
    const told = warningIn(state, talk)?.told;
    if (!told) return null;
    switch (slot) {
      case 'hunterLooks':
        return looksOf(told);
      case 'hunterHe':
        return WORDS[told.sex].they;
      case 'hunterHim':
        return WORDS[told.sex].them;
      case 'hunterHis':
        return WORDS[told.sex].their;
      case 'hunterName':
        return told.name;
      case 'hunterArea':
        return areaOf(told.position);
      case 'hunterWhen':
        return whenOf(told.time, state.time);
      case 'hunterState':
        return told.condition && CONDITION_WORDS[told.condition];
      case 'hunterWeapon':
        return told.weapon && (WEAPON_WORDS[told.weapon] ?? null);
    }
    return null;
  }
  if (slot.startsWith('prey')) {
    const id = preyOf(me, state.playerId);
    if (id === null) return null;
    const prey = state.contestants[id] as Contestant;
    const known = knowledgeOf(state, id);
    switch (slot) {
      case 'preyLooks':
        return looksOf(appearanceOf(prey));
      case 'preyHe':
        return WORDS[prey.sex].they;
      case 'preyHim':
        return WORDS[prey.sex].them;
      case 'preyArea':
        return known && areaOf(known.position);
      case 'preyWhen':
        return known && whenOf(known.time, state.time);
    }
    return null;
  }
  if (!slot.startsWith('victim') && !slot.startsWith('wrong')) return undefined;
  const wrong = targetOf(me.mind) === state.playerId ? me.mind.revenge?.wrong : undefined;
  if (!wrong) return null;
  if (slot === 'wrongArea') return areaOf(wrong.position);
  if (slot === 'wrongWhen') return whenOf(wrong.time, state.time);
  if (wrong.victim === null) return null;
  const victim = state.contestants[wrong.victim] as Contestant;
  switch (slot) {
    case 'victim':
      return relationOf(me, victim);
    case 'victimName':
      return victim.name.given;
    case 'victimHe':
      return WORDS[victim.sex].they;
    case 'victimHim':
      return WORDS[victim.sex].them;
  }
  return null;
}

/** The same for the people in the player's goals. Undefined if the gap is about something else. */
function goalWordFor(slot: string, state: GameState, me: Npc, talk: Talk | null): string | null | undefined {
  const personOf = (id: ContestantId) => state.contestants[id] as Contestant;
  if (/^(yourM|m)issing/.test(slot)) {
    const goal = goalFrom(state, me.id, talk);
    if (!goal) return null;
    const { [goal.target]: target } = state.contestants;
    if (!target) return null;
    const { position, time } = newsOf(state, goal);
    switch (slot) {
      case 'missing':
        return relationOf(me, target);
      case 'yourMissing':
        return relationFor(relationOf(me, target), 'your', 'you');
      case 'missingName':
        return target.name.given;
      case 'missingLooks':
        return looksOf(goal.told);
      case 'missingHe':
        return WORDS[target.sex].they;
      case 'missingHim':
        return WORDS[target.sex].them;
      case 'missingArea':
        return position && areaOf(position);
      case 'missingWhen':
        return position && whenOf(time, state.time);
    }
    return null;
  }
  if (slot.startsWith('seeker') || slot === 'wantedName') {
    const goal = goalAbout(state, me.id, talk);
    if (!goal) return null;
    const seeker = personOf(goal.asker);
    const known = knowledgeOf(state, goal.asker);
    const last = known && known.time > goal.takenAt ? known : { position: goal.position, time: goal.takenAt };
    switch (slot) {
      case 'wantedName':
        return personOf(goal.target).name.given;
      case 'seekerName':
        return seeker.name.given;
      case 'seekerHe':
        return WORDS[seeker.sex].they;
      case 'seekerHim':
        return WORDS[seeker.sex].them;
      case 'seekerArea':
        return areaOf(last.position);
      case 'seekerWhen':
        return whenOf(last.time, state.time);
    }
    return null;
  }
  if (slot.startsWith('target')) {
    const goal = goalToAskAbout(state, me.id);
    if (!goal) return null;
    return slot === 'targetLooks' ? looksOf(goal.told) : slot === 'targetHim' ? WORDS[goal.told.sex].them : null;
  }
  return undefined;
}

export function fill(text: string, state: GameState, id: ContestantId, talk: Talk | null): string {
  const me = npcOf(state, id) as Npc;
  return text.replace(/\{(\w+)\}/g, (gap, slot: string) => {
    const word = wordFor(slot.charAt(0).toLowerCase() + slot.slice(1), state, me, talk);
    if (word === null) throw new Error(`Nothing to fill ${gap} with in: ${text}`);
    return /^[A-Z]/.test(slot) ? word.charAt(0).toUpperCase() + word.slice(1) : word;
  });
}

/** The text that fits best, with its gaps filled. */
export function word(
  options: readonly VariedSays[],
  state: GameState,
  id: ContestantId,
  talk: Talk | null,
  reason: Reason | null = null,
): string {
  const { text, or = [], if: when } = bestFit(options, factsOf(state, id, talk, reason)) as VariedSays;
  const ways = [text, ...or];
  return fill(ways[turnOf(state, id, talk, when) % ways.length] as string, state, id, talk);
}

/** Goes up by one each time the same words could come again, so that they never come twice running. */
function turnOf({ talks, history }: GameState, id: ContestantId, talk: Talk | null, when: When = {}): number {
  if (!talk) return id + history.filter(({ who, type }) => who === id && type === 'gave-hint').length;
  const earlier = talks.filter((one) => one.with === id);
  const isForOneLine = typeof when.said === 'string';
  if ('end' in nodeOf(talk) && !isForOneLine) return id + earlier.filter(({ hadClosing }) => hadClosing).length;
  const line = talk.said.at(-1);
  return id + earlier.filter(({ said }) => line === undefined || said.includes(line)).length;
}

/** What someone calls out to the player: a warning, after a word to stop them. */
export function calledBy(state: GameState, id: ContestantId, warning: number): string {
  const talk = { ...newTalk('stranger'), news: testimonyOf(state, warning) };
  return [CALLS_OUT, WARNINGS].map((options) => word(options, state, id, talk)).join(' ');
}
