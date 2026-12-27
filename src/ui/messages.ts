import {
  departureOrder,
  isAlive,
  isStarving,
  quadrantAt,
  tiredness,
  visibleSites,
  type Contestant,
  type ContestantEvent,
  type DeathCause,
  type GameEvent,
  type GameState,
  type Position,
  type RejectionReason,
  type VisibleSite,
} from '../sim/index.ts';
import { formatTime, isSamePlace, itemName, quadrantName } from './text.ts';

/** The first words of a run, for a player who may have had to wait for their turn to leave. */
export function describeStart(state: GameState): string {
  const { time, playerId } = state;
  const ahead = departureOrder(state).indexOf(playerId);
  if (time === 0 || ahead < 1) return 'You are awake. The island is quiet.';
  const others = ahead === 1 ? 'One person has' : `${ahead} people have`;
  return `${others} left before you. At ${formatTime(time)} it is your turn, and the doors lock behind you.`;
}

/** The events in a list that happened to the player. */
export function playerEvents(state: GameState, events: readonly GameEvent[]): ContestantEvent[] {
  return events.filter(
    (event): event is ContestantEvent =>
      'contestantId' in event && event.contestantId === state.playerId,
  );
}

/** What to tell the player about everything one of their actions led to. */
export function describeStep(
  before: GameState,
  after: GameState,
  events: readonly GameEvent[],
): string {
  const sentences = playerEvents(after, events).map((event) => describeEvent(event, after));
  const ending = events.find((event) => event.type === 'ended');
  if (ending?.outcome === 'sole-survivor') sentences.push('You are the last one left alive.');
  if (ending?.outcome === 'time-up') sentences.push('The last day is over, and you are alive.');

  const [was, is] = [before, after].map((state) => state.contestants[state.playerId]);
  if (was && is && isAlive(is) && isStarving(is, after.time) && !isStarving(was, before.time)) {
    sentences.push('You are starving. Eat something soon.');
  }
  if (was && is && isAlive(is)) sentences.push(describeTiredness(was, is));
  return sentences.filter((sentence) => sentence !== '').join(' ');
}

/** Shares of the way to collapsing at which the player is warned, the most urgent first. */
const TIREDNESS_WARNINGS = [
  { from: 0.9, text: 'You can barely stand. Sleep now, or you will drop where you are.' },
  { from: 0.7, text: 'Your eyes keep closing. You need to sleep soon.' },
] as const;

/** Said once each time the player gets tired enough for it. */
function describeTiredness(was: Contestant, is: Contestant): string {
  const reached = TIREDNESS_WARNINGS.find(({ from }) => tiredness(is) >= from);
  return reached && tiredness(was) < reached.from ? reached.text : '';
}

function describeEvent(event: ContestantEvent, after: GameState): string {
  switch (event.type) {
    case 'departed':
      return 'It is your turn. You are sent out, and the doors lock behind you.';
    case 'moved':
      return isSamePlace(quadrantAt(event.from), quadrantAt(event.to))
        ? ''
        : `You cross into ${quadrantName(event.to)}.`;
    case 'searched': {
      const spotted = describeDiscoveries(event.discovered, after);
      if (event.found) return `${spotted} You find ${itemName(event.found.type)}.`.trim();
      if (event.pickedClean) return `${spotted} The ground here has been picked clean.`.trim();
      return spotted || 'You find nothing.';
    }
    case 'scanned':
      return (
        describeDiscoveries(event.discovered, after) || 'You look around, but see nothing new.'
      );
    case 'rested':
      return event.healed > 0
        ? 'You rest and feel a little better.'
        : 'You sit and catch your breath.';
    case 'ate':
      return `You eat ${itemName(event.food.type)}.`;
    case 'collapsed':
      return 'You collapse from exhaustion.';
    case 'slept':
      return `You wake. It is ${formatTime(after.time)}.`;
    case 'woken': {
      const here = after.contestants[event.contestantId]?.position;
      const area = here ? quadrantName(here) : 'This area';
      return `The dawn announcement wakes you. ${area} will be a danger zone next dawn.`;
    }
    case 'died':
      return DEATHS[event.cause] ?? 'You are dead.';
    default:
      // The sim may report things the UI does not know how to describe yet.
      return '';
  }
}

const DEATHS: Readonly<Record<DeathCause, string>> = {
  'kill-zone': 'Your collar goes off. You are dead.',
  detonation: 'Time is up. Every collar goes off. You are dead.',
  hunger: 'You have starved to death.',
};

const DISCOVERIES: Readonly<Record<VisibleSite['kind'], string>> = {
  cache: 'a hidden cache',
  food: 'a food supply',
  lot: 'a building',
  base: 'the base',
};

function describeDiscoveries(ids: readonly number[], state: GameState): string {
  const here = state.contestants[state.playerId]?.position;
  const sites = visibleSites(state, state.playerId).filter(({ id }) => ids.includes(id));
  const [first] = sites;
  if (!first || !here) return '';
  if (sites.length > 1) return `You spot ${sites.length} hidden places. They are on your map.`;
  return `You spot ${DISCOVERIES[first.kind]} ${bearing(here, first.position)}.`;
}

/** Which way something lies, to the nearest of eight directions. */
export function bearing(from: Position, to: Position): string {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  if (dx === 0 && dy === 0) return 'right here';
  // An offset counts as straight along one side if the other is less than about 22 degrees off.
  const isSideways = Math.abs(dx) > 0.4 * Math.abs(dy);
  const isUpright = Math.abs(dy) > 0.4 * Math.abs(dx);
  const northSouth = isUpright ? (dy < 0 ? 'north' : 'south') : '';
  const eastWest = isSideways ? (dx < 0 ? 'west' : 'east') : '';
  return `to the ${[northSouth, eastWest].filter(Boolean).join('-')}`;
}

export function describeRejection(reason: RejectionReason): string {
  switch (reason) {
    case 'blocked':
      return 'The way is blocked.';
    case 'locked':
      return 'The doors are locked.';
    case 'no-food':
      return 'You have nothing to eat.';
    case 'inside':
      return 'You are still inside. Wait for your turn to leave.';
    case 'dead':
      return 'You are dead.';
    case 'run-over':
      return 'It is over.';
    default:
      return 'You cannot do that now.';
  }
}
