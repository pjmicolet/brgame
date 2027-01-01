import {
  isAlive,
  isStarving,
  lockedDoorView,
  newTirednessWarning,
  type Action,
  quadrantAt,
  visibleScene,
  visibleSites,
  walkView,
  type Contestant,
  type ContestantEvent,
  type DeathCause,
  type GameEvent,
  type GameState,
 
  type Position,
  type RejectionReason,
  type VisibleSite,
} from '../sim/index.ts';
import { describeHarbour } from './harbourText.ts';
import { describeBreakIn, describeTry, latestNoises } from './lockedDoor.ts';
import { describeCompany } from './onTheRun.ts';
import { describeArrival, describeSearching } from './placeText.ts';
import { describeShotDead } from './shots.ts';
import { countOf, countPeople, diedAsTimeRanOut, formatTime, foundName, isSamePlace, itemName, listed, quadrantName } from './text.ts';
import { describeSlept } from './sleepText.ts';
import { hasFood, isFull, isRested } from './waste.ts';
import { tracesIn, type Traces, type Visits } from './visits.ts';
import { LARGE_WORDS, largeWords, perLargeKind } from './largeWords.ts';
import { describeLeaving, describeWaking } from './sleepers.ts';

/** The events in a list that happened to the player. */
export function playerEvents(state: GameState, events: readonly GameEvent[]): ContestantEvent[] {
  return events.filter(
    (event): event is ContestantEvent =>
      'contestantId' in event && event.contestantId === state.playerId,
  );
}

/**
 * What to tell the player about everything one of their actions led to. `visits` is what they
 * remembered before it.
 */
export function describeStep(
  before: GameState,
  after: GameState,
  events: readonly GameEvent[],
  visits: Visits,
): string {
  const sentences = latestNoises(playerEvents(after, events)).map((event) => describeEvent(event, before, after, visits, events));
  sentences.push(describeNeeds(before, after, events));
  return sentences.filter((sentence) => sentence !== '').join(' ');
}

/** What a step meant for the run and for how the player is doing, whatever happened in it. */
export function describeNeeds(before: GameState, after: GameState, events: readonly GameEvent[]): string {
  const sentences: string[] = [];
  const ending = events.find((event) => event.type === 'ended');
  const isLastOne = ending?.outcome === 'sole-survivor';
  const collars = isLastOne || ending?.outcome === 'time-up' ? diedAsTimeRanOut(after) : 0;
  if (collars > 0) {
    sentences.push(`Time is up. Screams and explosions all around you, then silence. ${countPeople(collars)} died at once.`);
    if (isLastOne) sentences.push('You are the only one left.');
  }
  if (isLastOne && collars === 0) sentences.push('You are the last one left alive.');
  if (ending?.outcome === 'escaped') sentences.push('You have left the island, alive.');
  if (ending?.outcome === 'time-up' && collars === 0) sentences.push('The last day is over, and you are alive.');

  const [was, is] = [before, after].map((state) => state.contestants[state.playerId]);
  const isTold = playerEvents(after, events).some((event) => 'blockedBy' in event && event.blockedBy === 'starving');
  const isNewlyStarving = was && is && isStarving(is, after.time) && !isStarving(was, before.time);
  if (isNewlyStarving && isAlive(is) && !isTold) {
    sentences.push('You are starving. Eat something soon.');
  }
  if (was && is && isAlive(is)) sentences.push(describeTiredness(was, is));
  return sentences.filter((sentence) => sentence !== '').join(' ');
}

const TIREDNESS_WARNINGS = {
  'barely-standing': 'You can barely stand. Sleep now, or you will drop where you are.',
  'eyes-closing': 'Your eyes keep closing. You need to sleep soon.',
} as const;

/** Said once each time the player gets tired enough for it. */
function describeTiredness(was: Contestant, is: Contestant): string {
  const warning = newTirednessWarning(was, is);
  return warning ? TIREDNESS_WARNINGS[warning] : '';
}

export const COLLAR_GOES_OFF = 'Wrong code. The collar goes off.';

/** Encounters have words of their own, in `encounterText.ts`. News about companions gets a notice of its own. */
export function describeEvent(
  event: ContestantEvent,
  before: GameState,
  after: GameState,
  visits: Visits,
  /** Everything that happened in the same step. */
  events: readonly GameEvent[] = [event],
): string {
  const was = before.contestants[event.contestantId] as Contestant;
  switch (event.type) {
    case 'departed':
      return 'It is your turn. You are sent out, and the doors lock behind you.';
    case 'moved': {
      const isSame = isSamePlace(quadrantAt(event.from), quadrantAt(event.to));
      const crossing = isSame ? '' : `You cross into ${quadrantName(event.to)}.`;
      return [crossing, event.onHiddenCache ? HIDDEN_HINT : ''].filter(Boolean).join(' ');
    }
    case 'entered':
    case 'changed-room': {
      const scene = visibleScene(after, event.contestantId);
      if (!scene) return '';
      const company = event.type === 'changed-room' ? describeCompany(before, after, false) : '';
      // Once a visit, as the way in is by the entrance hall.
      const signs = event.type === 'entered' ? describeSigns(after) : '';
      return [describeArrival(scene), signs, TRACES[tracesIn(visits, scene)], company].filter(Boolean).join(' ');
    }
    case 'left':
      return '';
    case 'inspected':
      return describeSearches(event, events, after);
    case 'scanned':
      return (
        describeDiscoveries(event.discovered, after) || 'You look around, but see nothing new.'
      );
    case 'learned-of-place':
      return describeLearning(event, after);
    case 'saw-soldiers-hold':
      return describeSoldiersAt(event.site, after);
    case 'rested':
      return describeRest(event, after.contestants[event.contestantId] as Contestant);
    case 'ate': {
      const food = itemName(event.food.type);
      return isFull(was, before) ? `You eat ${food}, but you were not hungry.` : `You eat ${food}.`;
    }
    case 'used-medicine':
      return describeTreatment(event, after.contestants[event.contestantId] as Contestant);
    case 'interrupted':
      return CUT_SHORT[event.action] ?? '';
    case 'loaded-gun': {
      const gun = event.gun;
      return `You load ${countOf(event.rounds, 'round')} into the ${gun}. It holds ${countOf(event.shots, 'shot')} now.`;
    }
    case 'collar-opened':
      return 'The code is right. The collar opens.';
    case 'collar-warned':
      return `Wrong code. The collar beeps. You have ${countOf(event.triesLeft, 'more chance')}.`;
    case 'collar-unreached':
      return 'They are too far away now to try the code.';
    case 'watched-soldiers':
    case 'soldier-noticed':
    case 'soldier-shot':
    case 'soldier-struck':
    case 'soldier-killed':
    case 'alarm-over':
    case 'left-by-boat':
      return describeHarbour(event, before);
    case 'collapsed':
      return 'You collapse from exhaustion.';
    case 'woke-companions':
      return describeWaking(before, event.companions);
    case 'left-asleep':
      return describeLeaving(before, event.companions);
    case 'slept':
      return `You wake. It is ${formatTime(after.time)}. ${describeSlept(event, before, after, events)}${isRested(was) && event.healed === 0 ? ' You were not tired to begin with.' : ''}`;
    case 'woken': {
      const here = after.contestants[event.contestantId]?.position;
      const area = here ? quadrantName(here) : 'This area';
      return `The dawn announcement wakes you. ${area} will be a danger zone next dawn. ${describeSlept(event, before, after, events)}`;
    }
    case 'died':
      if (event.cause === 'detonation' && after.aboard) return 'Out at sea, your collar goes off. You are dead.';
      return describeShotDead(event, after, playerEvents(after, events)) || (DEATHS[event.cause] ?? 'You are dead.');
    case 'heard-shots':
      return describeShots(event);
    case 'tried-door':
      return describeTry(event, lockedDoorView(before)?.roomKind ?? null);
    case 'heard-break-in':
      return describeBreakIn(event, after, visits);
    default:
      // The sim may report things the UI does not know how to describe yet.
      return '';
  }
}

function describeShots({ direction, isNear }: Extract<ContestantEvent, { type: 'heard-shots' }>): string {
  if (!direction) return 'You hear shots, right beside you!';
  return `You hear shots ${isNear ? 'close by' : 'far off'}, to the ${direction}.`;
}

function describeRest(
  { healed, blockedBy }: Extract<ContestantEvent, { type: 'rested' }>,
  player: Contestant,
): string {
  if (blockedBy === 'starving') {
    const remedy = hasFood(player) ? 'Eat something soon.' : 'Find something to eat.';
    return `You rest, but you are starving and recover nothing. ${remedy}`;
  }
  if (blockedBy === 'full-health') return 'You rest, but you were at full health already.';
  const { health, maxHealth } = player;
  const isWell = health >= maxHealth;
  return `You rest and get ${healed} health back. ${isWell ? 'You are at full health.' : `You have ${health} of ${maxHealth}.`}`;
}

function describeTreatment(
  { medicine, healed }: Extract<ContestantEvent, { type: 'used-medicine' }>,
  { health, maxHealth }: Contestant,
): string {
  const how = medicine === 'bandages' ? 'You dress your wounds with bandages' : 'You treat your wounds with the medicine kit';
  const now = health >= maxHealth ? 'You are at full health.' : `You have ${health} of ${maxHealth}.`;
  return `${how} and get ${healed} health back. ${now}`;
}

/** Suggests a search, without saying what is there. */
const HIDDEN_HINT = 'The branches here have been moved.';

export const LOADING_CUT_SHORT = 'You stop loading. The gun is not loaded.';
export const DOOR_CUT_SHORT = 'You stop before the door gives. It is still locked.';
export const TREATMENT_CUT_SHORT = 'You stop treating your wounds. The medicine is not used up.';

const CUT_SHORT: Readonly<Partial<Record<Action['type'], string>>> = {
  'use-medicine': TREATMENT_CUT_SHORT,
  'load-gun': LOADING_CUT_SHORT,
  'open-door': DOOR_CUT_SHORT,
};

/** Empty anywhere but in a place that shows such signs. */
export function describeSigns(state: GameState): string {
  const signs = walkView(state)?.signs;
  const kind = signs && visibleScene(state, state.playerId)?.placeKind;
  return (kind && largeWords(kind)?.signs[signs]) || '';
}

const TRACES: Readonly<Record<Traces, string>> = {
  none: '',
  'someone-was-here': 'Things have been moved. Someone was here before you.',
  'someone-came-back': 'More has been moved. Someone has been here since you last looked.',
};

type Inspected = Extract<ContestantEvent, { type: 'inspected' }>;

/** Whether all there is to say of a search is that it turned up nothing. */
const isFruitless = (event: GameEvent | undefined): boolean =>
  event?.type === 'inspected' &&
  !event.wasOpened &&
  !event.reading &&
  !event.pickedClean &&
  event.found.length === 0 &&
  event.discovered.length === 0;

/** Several fruitless searches in a row are told as one, at the last of them. */
function describeSearches(event: Inspected, events: readonly GameEvent[], after: GameState): string {
  const at = events.indexOf(event);
  if (!isFruitless(event)) return describeInspection(event, after);
  if (isFruitless(events[at + 1])) return '';
  let count = 1;
  while (isFruitless(events[at - count])) count++;
  return count === 1 ? describeInspection(event, after) : `You search ${count} spots and find nothing you can use.`;
}

/** The same words whether there was nothing, or something the player missed. */
function describeInspection(event: Inspected, after: GameState): string {
  const { thingKind, found, discovered, pickedClean, wasOpened } = event;
  return [
    describeSearching(thingKind),
    // Nobody searches the same thing twice, so it was not the player who opened it.
    wasOpened ? 'Someone else got to it first.' : '',
    describeDiscoveries(discovered, after),
    found.length > 0 ? `You find ${listed(found.map(foundName))}.` : '',
    pickedClean ? 'The ground around here has been picked clean.' : '',
    event.reading && found.length === 0 ? 'You find something to read.' : '',
    event.reading || found.length > 0 || pickedClean || discovered.length > 0 ? '' : 'You find nothing you can use.',
  ]
    .filter((sentence) => sentence !== '')
    .join(' ');
}

const DEATHS: Readonly<Record<DeathCause, string>> = {
  'kill-zone': 'Your collar goes off. You are dead.',
  detonation: 'Time is up. Every collar goes off. You are dead.',
  hunger: 'You have starved to death.',
  tampering: 'Wrong code. Your collar goes off. You are dead.',
  soldiers: 'The soldiers have shot you. You are dead.',
  killed: 'You are dead.',
};

const DISCOVERIES: Readonly<Record<VisibleSite['kind'], string>> = {
  cache: 'a hidden cache',
  food: 'a food supply',
  lot: 'a building',
  base: 'the base',
  ...perLargeKind((kind) => LARGE_WORDS[kind].the),
};

function describeDiscoveries(ids: readonly number[], state: GameState): string {
  const here = state.contestants[state.playerId]?.position;
  const sites = visibleSites(state, state.playerId).filter(({ id }) => ids.includes(id));
  const [first] = sites;
  if (!first || !here) return '';
  if (sites.length > 1) return `You spot ${sites.length} hidden places. They are on your map.`;
  if (isSamePlace(here, first.position)) {
    return `You spot ${DISCOVERIES[first.kind]} right here. Go out and come back in to get to it.`;
  }
  return `You spot ${DISCOVERIES[first.kind]} ${bearing(here, first.position)}.`;
}

function describeLearning({ site: id, how, heldBySoldiers }: Extract<ContestantEvent, { type: 'learned-of-place' }>, state: GameState): string {
  const here = state.contestants[state.playerId]?.position;
  const site = state.sites[id];
  if (!site || !here) return '';
  const start = how === 'radar' ? 'The radar shows' : 'You see';
  return `${start} ${DISCOVERIES[site.kind]} ${bearing(here, site.position)}.${heldBySoldiers ? ' Soldiers with rifles hold it.' : ''} It is on your map now.`;
}

function describeSoldiersAt(id: number, state: GameState): string {
  const here = state.contestants[state.playerId]?.position;
  const site = state.sites[id];
  return site && here ? `Soldiers with rifles hold ${DISCOVERIES[site.kind]} ${bearing(here, site.position)}.` : '';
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

const REJECTIONS: Partial<Record<RejectionReason, string>> = {
  blocked: 'The way is blocked.',
  locked: 'The doors are locked.',
  'in-location': 'You have to go out first.',
  'not-in-location': 'You have to go in first.',
  'no-way-out': 'You cannot get outside from here. Go back through the building.',
  'out-of-reach': 'You cannot reach that from here.',
  'already-searched': 'You have already been through that.',
  'no-food': 'You have nothing to eat.',
  'no-medicine': 'You have nothing of that kind to treat yourself with.',
  'full-health': 'You are not hurt. Keep it for when you are.',
  'no-gun': 'You have no gun to load.',
  'gun-full': 'Your gun is full already.',
  'no-ammunition': 'You have no ammunition.',
  'no-collar-tool': 'You have nothing to open a collar with.',
  'collar-open': 'That collar is open already.',
  'not-at-quay': 'There is no boat here.',
  'no-fuel': 'The tank of the boat is empty.',
  'no-battery': 'The engine is dead. The boat has no battery.',
  'boat-full': 'There are not enough seats in the boat.',
  'cannot-come': 'Someone you chose is not coming.',
  inside: 'You are still inside. Wait for your turn to leave.',
  dead: 'You are dead.',
  'run-over': 'It is over.',
};

export const describeRejection = (reason: RejectionReason): string => REJECTIONS[reason] ?? 'You cannot do that now.';
