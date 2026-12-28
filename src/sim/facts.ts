import { clockAt, hoursToTicks } from './clock.ts';
import { isAlive } from './condition.ts';
import { CONFIG } from './config.ts';
import type { Facts, Level, Manner, Says, When } from './dialogue/types.ts';
import { appearanceOf, conditionOf } from './encounter-view.ts';
import { foodOf, isHungry, npcOf, type Npc } from './factors.ts';
import { feelingToward } from './feelings.ts';
import { areCompanions, companionsInSight, companionsOf } from './groups.ts';
import { distance, quadrantAt } from './map.ts';
import { isBelievedAlive, recentDeath, weighStaying } from './social.ts';
import type {
  Contestant,
  ContestantId,
  GameState,
  Position,
  Reason,
  Talk,
  Ticks,
  Trait,
} from './types.ts';
import { bestWeapon, isAtBase } from './violence.ts';

/** What is true when two people talk, for conditions in dialogue, and the words that go into gaps. */

const RULES = CONFIG.encounters.conversation;

const playerIn = (state: GameState): Contestant => state.contestants[state.playerId] as Contestant;

const levelOf = (value: number, { low, high }: { low: number; high: number }): Level =>
  value <= low ? 'low' : value >= high ? 'high' : 'middle';

/** How someone comes across. It follows from who they are, and from whom they have lost. */
export function mannerOf({ mind }: Pick<Npc, 'mind'>, now: Ticks): Manner {
  const { bold, calm, trusting, generous } = mind.traits;
  const { frightened, hard, friendly } = RULES.manners;
  if (mind.outlook === 'give-up' || recentDeath(mind, now)) return 'grieving';
  if (bold < frightened.boldBelow || (bold < frightened.nervousBoldBelow && calm < frightened.calmBelow)) return 'frightened';
  if (trusting < hard.trustingBelow && bold >= hard.boldFrom) return 'hard';
  if (trusting >= friendly.trustingFrom && generous >= friendly.generousFrom) return 'friendly';
  return 'plain';
}

/** Whom they want to find, if that person is alive as far as they know and not with them. */
export function soughtBy(state: GameState, me: Npc): Contestant | null {
  const { kind, target } = me.mind.goal;
  if (kind !== 'protect' || target === null || !isBelievedAlive(me.mind, target)) return null;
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

const aboutOf = (reason: Reason | null): Facts['about'] => {
  if (reason === null) return 'none';
  if (reason.type === 'need') return 'food';
  if (reason.type === 'situation' && reason.situation === 'has-more-food') return 'unequal';
  if (reason.type === 'situation' && reason.situation === 'days-running-out') return 'days';
  return reason.type === 'situation' && reason.situation === 'slowed-down' ? 'slow' : 'other';
};

/** The last time they turned the player down, if any. */
export const lastAnswer = ({ talks }: GameState, id: ContestantId) =>
  talks.findLast((one) => one.with === id && (one.outcome === 'not-yet' || one.outcome === 'refuses'));

function isAskable(state: GameState, id: ContestantId): boolean {
  const last = lastAnswer(state, id);
  const hours = last ? RULES.askAgainHours[last.outcome as 'not-yet' | 'refuses'] : 0;
  return !last || state.time - last.time >= hoursToTicks(hours);
}

/** Everything about someone and the player that dialogue can depend on. */
export function factsOf(state: GameState, id: ContestantId, talk: Talk | null, reason: Reason | null = null): Facts {
  const me = npcOf(state, id) as Npc;
  const { mind } = me;
  const { time, encounter, playerId } = state;
  const player = playerIn(state);
  const isHere = encounter?.other === id;
  const feelings = feelingToward(mind, playerId, time);
  const levels = Object.fromEntries(
    Object.entries(mind.traits).map(([trait, value]) => [trait, levelOf(value, RULES.traits)]),
  ) as Record<Trait, Level>;
  const { day, isNight } = clockAt(time);
  const known = state.acquaintances.find((one) => one.id === id);
  const sought = soughtBy(state, me);
  const news = talk?.news ?? null;
  const companions = companionsOf(state, id).filter((one) => one.id !== playerId);
  const isCompanion = areCompanions(state, id, playerId);
  return {
    ...levels,
    manner: mannerOf(me, time),
    value: mind.value,
    goal: mind.goal.kind,
    outlook: mind.outlook,
    likes: levelOf(feelings.affection, RULES.feelings.affection),
    trusts: levelOf(feelings.trust, RULES.feelings.trust),
    fears: levelOf(feelings.fear, RULES.feelings.fear),
    health: conditionOf(me),
    hungry: foodOf(me) === 0 && isHungry(me, time),
    killed: state.contestants.some(({ death }) => death?.by === id),
    company: companions.some((one) => distance(one.position, me.position) <= CONFIG.encounters.companionRange),
    seeking: sought !== null,
    guarding: mind.goal.kind === 'protect' && mind.goal.target !== null && areCompanions(state, id, mind.goal.target),
    lost: recentDeath(mind, time) !== undefined,
    day,
    night: isNight,
    met: known !== undefined,
    last: state.talks.findLast((one) => one.with === id)?.outcome ?? 'none',
    watched: isHere && encounter.isWatched,
    cameToTalk: isHere && encounter.cameToTalk,
    said: talk?.said.at(-1) ?? '',
    name: known?.isNamed ? 'told' : isHere && encounter.asked.includes('ask-name') ? 'refused' : 'unknown',
    news: news === null ? 'none' : news === 'refused' ? news : news.kind === 'attacker' && news.hasKilled ? 'killer' : news.kind,
    sought: (sought && knowledgeOf(state, sought.id)?.how) ?? 'unknown',
    askable: isAskable(state, id),
    obstacle: talk?.obstacle ?? 'none',
    youArmed: bestWeapon(player) !== null,
    youFood: foodOf(player) > 0,
    youAlone: companionsInSight(state, playerId).length === 0,
    youHurt: conditionOf(player) !== 'unhurt',
    youKilled: killsOf(state),
    content: !isCompanion || weighStaying(me, companionsOf(state, id), time).isYes,
    leaving: mind.plan !== null,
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

const WORDS = {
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

const looksOf = (person: Pick<Contestant, 'sex'> & { apparentAge: number }): string =>
  `${person.sex === 'female' ? 'woman' : 'man'} of about ${person.apparentAge}`;

/** Such as "C4", as on the map. */
const areaOf = (position: Position): string => {
  const { x, y } = quadrantAt(position);
  return `${String.fromCharCode('A'.charCodeAt(0) + x)}${y + 1}`;
};

const whenOf = (time: Ticks, now: Ticks): string => {
  const [then, { day }] = [clockAt(time).day, clockAt(now)];
  return then === day ? 'today' : then === day - 1 ? 'yesterday' : `on day ${then}`;
};

/**
 * What can go into a gap. Null if there is nothing true to say, which `dialogue/check.ts` makes sure
 * never happens. `{Name}` with a capital starts with one.
 */
function wordFor(slot: string, state: GameState, me: Npc, talk: Talk | null): string | null {
  const { they, them, their } = WORDS[me.sex];
  const { goal } = me.mind;
  const isNamed = state.acquaintances.some(({ id, isNamed: is }) => id === me.id && is);
  const other = goal.kind === 'protect' && goal.target !== null ? (state.contestants[goal.target] as Contestant) : null;
  const known = other && knowledgeOf(state, other.id);
  const news = talk?.news && talk.news !== 'refused' ? talk.news : null;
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
      return lost.startsWith('my ') ? lost.replace('my', 'your') : WORDS[(state.contestants[who] as Contestant).sex].them;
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
  options: readonly Says[],
  state: GameState,
  id: ContestantId,
  talk: Talk | null,
  reason: Reason | null = null,
): string {
  const { text } = bestFit(options, factsOf(state, id, talk, reason)) as Says;
  return fill(text, state, id, talk);
}
