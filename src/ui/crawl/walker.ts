import {
  isSameSpot,
  type Building,
  type Direction,
  type GridSpot as Spot,
  type GridStance as Stance,
  type PlanLink as Link,
} from '../../sim/index.ts';
import { DIRECTIONS, turned } from '../directions.ts';

/** Walking a grid in steps and quarter turns, with smooth glides between them. */

export type Move = 'forward' | 'back' | 'left' | 'right' | 'turn-left' | 'turn-right';

export const PACE = {
  step: 170,
  turn: 170,
  /** A step with a door to push open. */
  door: 270,
  stairs: 640,
  bump: 130,
  /** A held turn key waits this long before the next quarter, so that a slow tap turns only once. */
  turnAgain: 110,
  doorCloses: 260,
} as const;
/** How far a bump goes, in tiles. */
const BUMP_REACH = 0.07;
/** Part of the way through a door by which it is fully open. */
const DOOR_OPEN_BY = 0.5;

const SIDES: Readonly<Record<Exclude<Move, 'turn-left' | 'turn-right'>, number>> = { forward: 0, right: 1, back: 2, left: 3 };

export const sideOf = (facing: Direction, move: keyof typeof SIDES): Direction => turned(facing, SIDES[move]);

interface Glide {
  move: Move;
  kind: 'step' | 'turn' | 'bump' | 'stairs';
  from: Stance;
  to: Stance;
  link: Link | null;
  lasts: number;
  age: number;
}

/** Where the eyes are at this moment. */
export interface Pose {
  level: number;
  /** In tiles, with the middle of a tile at a half. */
  x: number;
  y: number;
  /** Quarter turns to the right from north. */
  quarters: number;
  /** From 0 to 1, which is black. Used on stairs. */
  dark: number;
}

export class Walker {
  stance: Stance;
  private readonly building: Building;
  /** Somebody in the way. */
  private readonly isTaken: (spot: Spot) => boolean;
  private glide: Glide | null = null;
  private held: Move[] = [];
  /** The latest press that nothing has been done with yet. */
  private waiting: Move | null = null;
  /** Bumped into something with this key, which does nothing more until it is pressed again. */
  private stopped: Move | null = null;
  private pause = 0;
  private closing: { link: Link; left: number } | null = null;

  constructor(building: Building, start: Stance, isTaken: (spot: Spot) => boolean = () => false) {
    this.building = building;
    this.stance = start;
    this.isTaken = isTaken;
  }

  press(move: Move): void {
    this.held = [...this.held.filter((other) => other !== move), move];
    this.waiting = move;
    this.stopped = null;
    this.pause = 0;
  }

  release(move: Move): void {
    this.held = this.held.filter((other) => other !== move);
  }

  /** When the window loses the keyboard. */
  letGo(): void {
    this.held = [];
    this.waiting = null;
  }

  get isMoving(): boolean {
    return this.glide !== null;
  }

  /** Where the player mostly is by now. During a glide it changes halfway, and `stance` at the end. */
  get here(): Stance {
    return this.glide && this.glide.age * 2 >= this.glide.lasts ? this.glide.to : this.stance;
  }

  /** Tiles that nobody else can step on now. */
  isOn(spot: Spot): boolean {
    return isSameSpot(spot, this.stance) || (this.glide !== null && isSameSpot(spot, this.glide.to));
  }

  /** Lets time pass. What is left of it after a step goes into the next, so that walking on is even. */
  update(ms: number): void {
    if (this.closing && (this.closing.left -= ms) <= 0) this.closing = null;
    for (let left = ms; left > 0; ) {
      if (!this.glide && !this.begin()) {
        this.pause = Math.max(0, this.pause - left);
        return;
      }
      const glide = this.glide as Glide | null;
      if (!glide) return;
      const spent = Math.min(left, glide.lasts - glide.age);
      glide.age += spent;
      left -= spent;
      if (glide.age >= glide.lasts) this.arrive(glide);
    }
  }

  private arrive({ kind, move, to, link }: Glide): void {
    this.glide = null;
    this.stance = to;
    if (kind === 'turn') this.pause = PACE.turnAgain;
    if (kind === 'bump') this.stopped = move;
    if (kind === 'step' && link?.kind === 'door') this.closing = { link, left: PACE.doorCloses };
  }

  private begin(): boolean {
    const pressed = this.waiting;
    this.waiting = null;
    const move = pressed ?? this.held.findLast((other) => other !== this.stopped);
    if (!move) return false;
    const isTurn = move === 'turn-left' || move === 'turn-right';
    if (!pressed && isTurn && this.pause > 0) return false;
    this.glide = this.plan(move);
    return true;
  }

  private plan(move: Move): Glide {
    const from = this.stance;
    const glide = { move, from, link: null, age: 0 };
    if (move === 'turn-left' || move === 'turn-right') {
      const facing = turned(from.facing, move === 'turn-left' ? -1 : 1);
      return { ...glide, kind: 'turn', to: { ...from, facing }, lasts: PACE.turn };
    }
    const step = this.building.stepFrom(from, sideOf(from.facing, move));
    const isStairs = step?.link?.kind === 'stairs';
    // Nobody goes down stairs backwards.
    if (!step || (isStairs && move !== 'forward') || this.building.furnitureAt(step.to) || this.isTaken(step.to)) {
      return { ...glide, kind: 'bump', to: from, lasts: PACE.bump };
    }
    if (isStairs) return { ...glide, kind: 'stairs', to: step.link?.to as Stance, link: step.link, lasts: PACE.stairs };
    const lasts = step.link?.kind === 'door' ? PACE.door : PACE.step;
    return { ...glide, kind: 'step', to: { ...step.to, facing: from.facing }, link: step.link, lasts };
  }

  pose(): Pose {
    const still = (stance: Stance): Pose => ({
      level: stance.level,
      x: stance.x + 0.5,
      y: stance.y + 0.5,
      quarters: DIRECTIONS.indexOf(stance.facing),
      dark: 0,
    });
    if (!this.glide) return still(this.stance);
    const { kind, move, from, to, age, lasts } = this.glide;
    const done = age / lasts;
    const start = still(from);
    const ahead = (part: number): Pose => {
      const quarters = move === 'turn-left' || move === 'turn-right' ? 0 : start.quarters + SIDES[move];
      const angle = (quarters * Math.PI) / 2;
      return { ...start, x: start.x + Math.sin(angle) * part, y: start.y - Math.cos(angle) * part };
    };
    switch (kind) {
      case 'turn':
        return { ...start, quarters: start.quarters + (move === 'turn-left' ? -done : done) };
      case 'bump':
        return ahead(Math.sin(done * Math.PI) * BUMP_REACH);
      case 'stairs':
        return done < 0.5 ? { ...ahead(done * 0.8), dark: done * 2 } : { ...still(to), dark: 2 - done * 2 };
      case 'step':
        return { ...start, x: start.x + (to.x - from.x) * done, y: start.y + (to.y - from.y) * done };
    }
  }

  /** How far a door stands open at this moment, from 0 to 1. */
  opennessOf(link: Link): number {
    if (this.glide?.link === link) {
      // Backing out, the door is behind the eyes until it has been passed.
      return this.glide.move === 'back' ? 1 : Math.min(1, this.glide.age / this.glide.lasts / DOOR_OPEN_BY);
    }
    return this.closing?.link === link ? this.closing.left / PACE.doorCloses : 0;
  }
}
