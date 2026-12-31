import type { Direction } from '../sim/index.ts';
import type { KeyPress } from './clicks.ts';

/** Physical key positions, so the same fingers walk on any keyboard layout. */
const DIRECTION_KEYS: Readonly<Record<string, Direction>> = {
  ArrowUp: 'north',
  KeyW: 'north',
  ArrowRight: 'east',
  KeyD: 'east',
  ArrowDown: 'south',
  KeyS: 'south',
  ArrowLeft: 'west',
  KeyA: 'west',
};

/** Keys that take what is chosen. */
export const isConfirmKey = (code: string): boolean => code === 'Enter' || code === 'NumpadEnter' || code === 'Space';

export const directionOf = (code: string): Direction | null => DIRECTION_KEYS[code] ?? null;

const MAP_KEYS = [
  ['E', 'search'],
  ['F', 'look'],
  ['R', 'rest'],
  ['C', 'eat'],
  ['B', 'bag'],
  ['M', 'map'],
] as const;

/** The keys under the map. There is no room for all of them, and whoever has a goal or was warned of someone has found the help. */
export const keysFor = (hasGoals: boolean, hasRead = false) => [...MAP_KEYS, lastKey(hasGoals, hasRead)];

function lastKey(hasGoals: boolean, hasRead: boolean) {
  if (hasGoals) return ['J', 'goals'] as const;
  if (hasRead) return ['J', 'read'] as const;
  return ['H', 'help'] as const;
}

/** The keys in a large place. There is no room for all of them: once something was read, J takes the place of the help. */
export function walkHints(isLockedAhead: boolean, hasRead: boolean, hasGoals: boolean): string {
  const [key, use] = keysFor(hasRead && hasGoals, hasRead).at(-1) as readonly [string, string];
  return `Enter: ${isLockedAhead ? 'get in' : 'search'}   Tab: plan   B: bag   ${key}: ${use}`;
}

/** The letter printed on a key, in capitals, or its name if it has none. */
export const letterOf = ({ key }: KeyPress): string =>
  key.length === 1 ? key.toUpperCase() : key;

/** Remembers which direction keys are down. The latest one pressed wins. */
export class WalkKeys {
  private held: string[] = [];
  /** A press that has not been acted on, so a quick tap is never lost. */
  private tapped: Direction | null = null;

  press(code: string): void {
    this.release(code);
    this.held.push(code);
    this.tapped = directionOf(code);
  }

  release(code: string): void {
    this.held = this.held.filter((other) => other !== code);
  }

  clear(): void {
    this.held = [];
    this.tapped = null;
  }

  /** Every direction held down, or tapped since the last call, for moving a pointer. */
  pull(): Direction[] {
    const directions = this.held.flatMap((code) => directionOf(code) ?? []);
    const tapped = this.tapped;
    this.tapped = null;
    return tapped && !directions.includes(tapped) ? [...directions, tapped] : directions;
  }

  /** The direction to walk in now, if any. */
  next(): Direction | null {
    const latest = this.held[this.held.length - 1];
    const direction = this.tapped ?? (latest ? directionOf(latest) : null);
    this.tapped = null;
    return direction;
  }
}
