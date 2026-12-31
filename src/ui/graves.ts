import { gravesInSight, type Contestant, type DeathCause, type GameState, type Grave, type ItemType } from '../sim/index.ts';
import { isOngoing } from './encounterMenu.ts';
import { clockAtText, isSamePlace } from './text.ts';

/** The graves that the player has seen, each as it was when last in sight. */
export const NO_GRAVES: readonly Grave[] = [];

/** Add the graves in sight now. The same list if there is nothing new in it. */
export function rememberGraves(known: readonly Grave[], state: GameState): readonly Grave[] {
  let graves = known;
  for (const grave of gravesInSight(state)) {
    const at = graves.findIndex(({ position }) => isSamePlace(position, grave.position));
    if (at < 0) graves = [...graves, grave];
    else if (graves[at]?.dead.length !== grave.dead.length) graves = graves.with(at, grave);
  }
  return graves;
}

export interface Reading {
  /** What the player reads on the stone now. Empty if nothing. */
  text: string;
  /** Set if something more urgent stands in the way, so it is read once that is over. */
  isUnread: boolean;
}

/** A stone is read on stepping up to it. `isUnread` is what the step before this one left. */
export function readGrave(before: GameState, after: GameState, isUnread: boolean): Reading {
  const [was, is] = [before, after].map((state) => state.contestants[state.playerId] as Contestant);
  const none = { text: '', isUnread: false };
  if (!was || !is || is.death || (!isUnread && isSamePlace(was.position, is.position))) return none;
  const grave = gravesInSight(after).find(({ position }) => isSamePlace(position, is.position));
  if (!grave) return none;
  return isOngoing(after) ? { text: '', isUnread: true } : { text: describeGrave(grave), isUnread: false };
}

type Dead = Grave['dead'][number];

/** Who lies there, how and when they died, and never by whose hand. */
export function describeGrave({ dead }: Grave): string {
  const [first] = dead;
  if (!first) return '';
  const fullName = ({ name }: Dead) => `${name.given} ${name.family}`;
  const told = (one: Dead) => `${howDied(one)}, ${clockAtText(one.time)}.`;
  if (dead.length === 1) return `Here lies ${fullName(first)}. ${capital(told(first))}`;
  return [`Here lie ${COUNTS[dead.length] ?? dead.length}.`, ...dead.map((one) => `${fullName(one)}: ${told(one)}`)].join(' ');
}

const COUNTS: Readonly<Record<number, string>> = { 2: 'two', 3: 'three', 4: 'four', 5: 'five' };
const capital = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

const CAUSES: Readonly<Record<Exclude<DeathCause, 'killed'>, string>> = {
  hunger: 'starved',
  'kill-zone': 'caught in a danger zone',
  detonation: 'killed by their collar when time ran out',
  tampering: 'killed by their collar',
  soldiers: 'shot by soldiers',
};

const WOUNDS: Readonly<Partial<Record<ItemType, string>>> = {
  pistol: 'shot',
  automatic: 'shot',
  crossbow: 'shot',
  knife: 'stabbed',
  fork: 'stabbed',
  axe: 'cut down',
  sickle: 'cut down',
  bat: 'beaten to death',
  'frying-pan': 'beaten to death',
  'pot-lid': 'beaten to death',
};

function howDied({ cause, weapon }: Dead): string {
  if (cause !== 'killed') return CAUSES[cause];
  return weapon === null ? 'killed with bare hands' : (WOUNDS[weapon] ?? 'killed');
}
