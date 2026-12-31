import { appearanceOf } from './appearance.ts';
import { required } from './assert.ts';
import { clockAt, startOfDay } from './clock.ts';
import { isAlive } from './condition.ts';
import { CONFIG } from './config.ts';
import { areCompanions } from './groups.ts';
import { distance } from './map.ts';
import type {
  Contestant,
  ContestantId,
  GameState,
  GoalClue,
  GoalNews,
  PlayerGoal,
  Position,
  Talk,
  Ticks,
} from './types.ts';

/** What can be asked about the goals that the player has taken on for others. goals.ts changes them. */

export const isOpen = ({ ending }: PlayerGoal): boolean => ending === null;

export const personIn = ({ contestants }: GameState, id: ContestantId): Contestant =>
  required(contestants[id], `There is no contestant ${id}`);

/** Everyone knows the names of the killers. */
export const isNamed = ({ acquaintances, contestants }: GameState, id: ContestantId): boolean =>
  contestants[id]?.isKiller === true || acquaintances.some((one) => one.id === id && one.isNamed);

/** Whether the player heard at dawn that they died. They know better about a collar that they opened themselves. */
export const isReadOut = ({ death, collarOpenedAt }: Contestant, now: Ticks): boolean =>
  death !== null && collarOpenedAt === undefined && death.time < startOfDay(clockAt(now).day);

const talkedAbout = ({ goals }: GameState, talk: Talk | null): PlayerGoal | null =>
  talk?.goal === undefined ? null : (goals[talk.goal] ?? null);

/** The goal that this person gave the player: the one they talk about, or else the last. */
export function goalFrom(state: GameState, id: ContestantId, talk: Talk | null): PlayerGoal | null {
  const current = talkedAbout(state, talk);
  if (current?.asker === id) return current;
  return state.goals.findLast(({ asker }) => asker === id) ?? null;
}

/** Whether the player knows for certain who the person they look for is. */
export const isKnown = (state: GameState, { target, clues }: PlayerGoal): boolean =>
  isNamed(state, target) || clues.some(({ type }) => type === 'met');

export const isKnownDead = ({ clues }: PlayerGoal): boolean => clues.some(({ type }) => type === 'dead');

export const answerOf = ({ clues }: PlayerGoal) => {
  const clue = clues.findLast(({ type }) => type === 'answer') as Extract<GoalClue, { type: 'answer' }> | undefined;
  return clue?.answer ?? null;
};

/** Whether someone could be the person sought, as far as the player can tell. */
export function couldBe(state: GameState, goal: PlayerGoal, id: ContestantId): boolean {
  const { asker, target, told, ruledOut } = goal;
  if (id === asker || id === state.playerId || ruledOut.includes(id)) return false;
  if (isNamed(state, id) || isKnown(state, goal)) return id === target;
  const { sex, apparentAge } = appearanceOf(personIn(state, id));
  return sex === told.sex && apparentAge === told.apparentAge;
}

/** The goal in which this person is, or may be, the one sought, and has yet to be told so. */
export function goalAbout(state: GameState, id: ContestantId, talk: Talk | null): PlayerGoal | null {
  const current = talkedAbout(state, talk);
  if (current && current.asker !== id && (current.target === id || current.ruledOut.includes(id))) return current;
  return (
    state.goals.findLast(
      (goal) => isOpen(goal) && !isKnownDead(goal) && answerOf(goal) === null && couldBe(state, goal, id),
    ) ?? null
  );
}

/** The goal to ask others about. */
export const goalToAskAbout = (state: GameState, id: ContestantId): PlayerGoal | null =>
  state.goals.findLast((goal) => isOpen(goal) && !isKnownDead(goal) && goal.asker !== id && !couldBe(state, goal, id)) ?? null;

export function isWithPlayer(state: GameState, id: ContestantId): boolean {
  const [one, player] = [personIn(state, id), personIn(state, state.playerId)];
  return isAlive(one) && areCompanions(state, id, player.id) && distance(one.position, player.position) <= CONFIG.social.sight;
}

/** The most important thing that the player can tell the one who asked, and has not yet. */
export function newsOf(state: GameState, goal: PlayerGoal): { news: GoalNews; position: Position | null; time: Ticks } {
  const found = (type: GoalClue['type']) => goal.clues.findLast((clue) => clue.type === type && !clue.isTold);
  const say = (news: GoalNews, clue: GoalClue) => ({ news, position: clue.position, time: clue.time });
  const dead = found('dead');
  if (dead?.type === 'dead') return say(dead.how === 'killed' ? 'killed' : 'dead', dead);
  const { target } = goal;
  const isHere = isKnown(state, goal) && isWithPlayer(state, target);
  if (isHere) return { news: 'with-you', position: personIn(state, target).position, time: state.time };
  const met = found('met');
  const answer = found('answer');
  if (answer?.type === 'answer') return say(answer.answer, met && met.time > answer.time ? met : answer);
  if (met) return say('met', met);
  const killed = found('killed-someone');
  if (killed) return say('killed-someone', killed);
  const seen = found('fits');
  const heard = found('heard');
  if (seen && (!heard || seen.time >= heard.time)) return say('seen', seen);
  return heard ? say('heard', heard) : { news: 'nothing', position: null, time: state.time };
}

/** The last place the one who asked knows of where they were together, or saw the other. */
export function lastSeenBy(state: GameState, id: ContestantId, target: ContestantId, isAtBase: (at: Position) => boolean) {
  const places = [
    ...state.contacts
      .filter(({ between, noticedBy }) => between.includes(target) && noticedBy.includes(id))
      .map(({ position, time }) => ({ position, time })),
    ...state.history
      .filter(
        ({ who, type, with: others }) =>
          TOGETHER.has(type) && ((who === id && others.includes(target)) || (who === target && others.includes(id))),
      )
      .map(({ at, time }) => ({ position: at, time })),
  ].filter(({ position }) => !isAtBase(position));
  return places.reduce<{ position: Position; time: Ticks } | null>(
    (last, one) => (last === null || one.time >= last.time ? one : last),
    null,
  );
}

const TOGETHER: ReadonlySet<string> = new Set(['joined', 'parted', 'slipped-away', 'stole-food', 'lost']);
