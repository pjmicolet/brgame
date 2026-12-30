import {
  visibleScene,
  type ContestantEvent,
  type DoorWayView,
  type GameState,
  type LockedDoorView,
  type OpenDoorAction,
  type RoomKind,
} from '../sim/index.ts';
import { theRoom } from './placeText.ts';
import { UI } from './style.ts';
import { itemLabel, itemName } from './text.ts';
import { visitTo, type Visits } from './visits.ts';

/** Locked doors: what can be done about the one in front, and what is told of doors being tried. */

type IndoorKind = Exclude<RoomKind, 'outdoors'>;
type Tried = Extract<ContestantEvent, { type: 'tried-door' }>;
type Heard = Extract<ContestantEvent, { type: 'heard-break-in' }>;

export interface LockedDoorMenu {
  type: 'locked-door';
  /** Index into the ways of `lockedDoorView`, with walking away after the last. */
  choice: number;
}

export const lockedName = (kind: RoomKind): string => `the door to ${theRoom(kind as IndoorKind)}`;

export const describeLocked = (kind: RoomKind): string => `The door to ${theRoom(kind as IndoorKind)} is locked.`;

export const WALK_AWAY = 'Walk away';
export const LOCKED_HINTS = 'Up, down: choose   Enter: try   Esc: back';

function wayName({ way, tool }: OpenDoorAction): string {
  if (way === 'unlock') return 'Unlock it with the keys';
  if (tool === null) return 'Break it down by hand';
  const how = way === 'pry' ? 'Pry it open' : 'Break it down';
  return `${how} with the ${itemLabel(tool).toLowerCase()}`;
}

/** The two lines of one way in: what to do, and what comes with it. */
export function wayWords({ action, chance, noise, minutes, mayBreak, isTiring }: DoorWayView): readonly [name: string, details: string] {
  const odds = chance === 'certain' ? 'certain' : `${chance} chance`;
  const costs = [odds, noise.replace('-', ' '), `${minutes} min`, ...(mayBreak ? ['may break'] : []), ...(isTiring ? ['tiring'] : [])];
  return [wayName(action), costs.join(', ')];
}

/** A line of the dialog. Kept apart from the drawing, so that the words can be tested without a screen. */
interface Line {
  text: string;
  colour: string;
  option?: { index: number; isChosen: boolean };
}

/** Ways shown at once. The rest scroll into view. */
const SHOWN = 5;

export function lockedDoorLines({ roomKind, ways }: LockedDoorView, choice: number): Line[] {
  const first = Math.max(0, Math.min(Math.min(choice, ways.length - 1) - SHOWN + 1, ways.length - SHOWN));
  const more = (text: string): Line => ({ text, colour: UI.blue });
  const option = (text: string, index: number, colour: string, isMarked: boolean): Line => ({
    text,
    colour,
    option: { index, isChosen: isMarked && index === choice },
  });
  return [
    { text: describeLocked(roomKind), colour: UI.amber },
    ...(first > 0 ? [more('(more above)')] : []),
    ...ways.slice(first, first + SHOWN).flatMap((way, i) => {
      const index = first + i;
      const [name, details] = wayWords(way);
      return [
        option(name, index, index === choice ? UI.white : UI.grey, true),
        option(`  ${details}`, index, index === choice ? UI.amber : UI.grey, false),
      ];
    }),
    ...(first + SHOWN < ways.length ? [more('(more below)')] : []),
    option(WALK_AWAY, ways.length, choice === ways.length ? UI.white : UI.grey, true),
    { text: LOCKED_HINTS, colour: UI.grey },
  ];
}

const RETRY = 'It is still locked. Press Enter to try again.';

/** `kind` is of the room behind the door, if the player was facing it. */
export function describeTry({ way, outcome, broke }: Tried, kind: RoomKind | null): string {
  const door = kind ? lockedName(kind) : 'the door';
  if (outcome === 'open-already') return `Someone else has opened ${door} already.`;
  const snapped = broke ? `Your ${itemLabel(broke).toLowerCase()} breaks! ` : '';
  if (outcome === 'failed') return `${snapped}${capital(door)} holds. ${RETRY}`;
  const opened = {
    unlock: `The key turns. ${capital(door)} is open.`,
    pry: `The lock gives. ${capital(door)} is open.`,
    break: `${capital(door)} gives way. It is open.`,
  };
  return `${opened[way]}${broke ? ` But you have broken ${itemName(broke)}.` : ''}`;
}

const capital = (text: string): string => `${text.charAt(0).toUpperCase()}${text.slice(1)}`;

/** Where a noise comes from, as far as the player can name it: a room they have stood in, or the one they are in. */
function whereFrom(through: number, after: GameState, visits: Visits): string {
  const scene = visibleScene(after, after.playerId);
  if (!scene) return '';
  if (through === scene.room) return 'right here';
  const kind = visitTo(visits, scene.place).rooms[through]?.kind;
  return kind ? `from ${theRoom(kind as IndoorKind)}` : 'from beyond one of the doors';
}

export function describeBreakIn({ through, isNear, way, gaveWay }: Heard, after: GameState, visits: Visits): string {
  const what = way === 'break' ? 'smashing at' : 'prying at';
  const far = isNear ? 'close by' : 'some way off';
  const where = whereFrom(through, after, visits);
  return `You hear someone ${what} a door ${far}${where ? `, ${where}` : ''}. ${gaveWay ? 'It gives way!' : 'It holds.'}`;
}

/**
 * Many tries can be heard while the player is busy for hours. Only the last from each side is worth telling,
 * which is the one where the door gave way, if it did.
 */
export function latestNoises(events: readonly ContestantEvent[]): ContestantEvent[] {
  const keyOf = (event: ContestantEvent) => (event.type === 'heard-break-in' ? `${event.through}/${event.way}` : null);
  return events.filter((event, i) => {
    const key = keyOf(event);
    return key === null || !events.slice(i + 1).some((later) => keyOf(later) === key);
  });
}
