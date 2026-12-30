import { CONFIG } from './config.ts';
import type { Ticks } from './types.ts';

const { ticksPerHour, hoursPerDay, dawnHour, duskHour } = CONFIG.time;

export interface ClockTime {
  /** From 1. A new day begins at dawn, so every day is a full 24 hours. */
  day: number;
  /** Hour on a 24-hour clock. */
  hour: number;
  minute: number;
  second: number;
  isNight: boolean;
}

/** Rounded, so that fractions of an hour stay whole ticks. */
export function hoursToTicks(hours: number): Ticks {
  return Math.round(hours * ticksPerHour);
}

/** The dawn that begins a day, counting from 1. */
export function startOfDay(day: number): Ticks {
  return hoursToTicks((day - 1) * hoursPerDay);
}

/** Convert `GameState.time` to a day and a time of day. */
export function clockAt(time: Ticks): ClockTime {
  const ticksPerDay = hoursPerDay * ticksPerHour;
  const timeOfDay = (time + dawnHour * ticksPerHour) % ticksPerDay;
  const secondOfHour = Math.floor(((timeOfDay % ticksPerHour) * 3600) / ticksPerHour);
  const hour = Math.floor(timeOfDay / ticksPerHour);
  return {
    day: Math.floor(time / ticksPerDay) + 1,
    hour,
    minute: Math.floor(secondOfHour / 60),
    second: secondOfHour % 60,
    isNight: hour < dawnHour || hour >= duskHour,
  };
}
