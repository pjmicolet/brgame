import type { Direction } from '../sim/index.ts';

/** Physical key positions, so the same fingers work on any keyboard layout. */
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

export const directionOf = (code: string): Direction | null => DIRECTION_KEYS[code] ?? null;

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

  /** The direction to walk in now, if any. */
  next(): Direction | null {
    const latest = this.held[this.held.length - 1];
    const direction = this.tapped ?? (latest ? directionOf(latest) : null);
    this.tapped = null;
    return direction;
  }
}
