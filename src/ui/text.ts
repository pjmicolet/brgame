import {
  clockAt,
  CONFIG,
  quadrantAt,
  type GameEvent,
  type Item,
  type Position,
  type RejectionReason,
  type Ticks,
} from '../sim/index.ts';

/** What to tell the player about something that happened to them, or null to say nothing. */
export function describeEvent(event: GameEvent, time: Ticks): string | null {
  switch (event.type) {
    case 'moved':
      return isSamePlace(quadrantAt(event.from), quadrantAt(event.to))
        ? null
        : `You cross into ${quadrantName(event.to)}.`;
    case 'searched':
      return event.found ? `You find ${ITEM_NAMES[event.found.kind] ?? 'something'}.` : 'You find nothing.';
    case 'scanned':
      return 'You take a long look around.';
    case 'rested':
      return event.healed > 0 ? 'You rest and feel a little better.' : 'You sit and catch your breath.';
    case 'slept':
      return `You wake. It is ${formatTime(time)}.`;
    default:
      // The sim may report things this screen does not know how to describe yet.
      return null;
  }
}

const ITEM_NAMES: Readonly<Record<Item['kind'], string>> = { food: 'some food', weapon: 'a weapon' };

export function describeRejection(reason: RejectionReason): string {
  switch (reason) {
    case 'blocked':
      return 'The way is blocked.';
    case 'locked':
      return 'The doors are locked.';
    case 'dead':
      return 'You are dead.';
    default:
      return 'You cannot do that now.';
  }
}

/** Column letter and row number from the north-west, such as "C4". */
export function quadrantName(position: Position): string {
  const { x, y } = quadrantAt(position);
  return `${String.fromCharCode('A'.charCodeAt(0) + x)}${y + 1}`;
}

export const isSamePlace = (a: Position, b: Position): boolean => a.x === b.x && a.y === b.y;

const twoDigits = (value: number): string => String(value).padStart(2, '0');

export function formatTime(time: Ticks): string {
  const { hour, minute } = clockAt(time);
  return `${twoDigits(hour)}:${twoDigits(minute)}`;
}

/** Such as "Day 2, 14:05". */
export const formatDayAndTime = (time: Ticks): string =>
  `Day ${clockAt(time).day}, ${formatTime(time)}`;

/** Such as "8 min", "1 h" or "1 h 30 min". */
export function formatDuration(ticks: Ticks): string {
  const minutes = Math.round((ticks * 60) / CONFIG.time.ticksPerHour);
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return `${rest} min`;
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`;
}
