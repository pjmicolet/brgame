import type { Direction } from '../../sim/index.ts';
import { turned } from '../directions.ts';
import { beside, isSameSpot, type Building, type Spot } from './grid.ts';

const STEP_MS = 620;
const REST_MS = 900;

/** Somebody walking up and down a straight stretch, for trying out what that looks like. */
export class Stroller {
  facing: Direction;
  private spot: Spot;
  private next: Spot | null = null;
  private age = 0;
  private rest = 0;
  private readonly building: Building;
  private readonly outward: Direction;
  private readonly turnsAt: Spot;
  private readonly isTaken: (spot: Spot) => boolean;

  /** `turnsAt` is where they turn back, unless the player is right behind them and would be shut in. */
  constructor(building: Building, spot: Spot, facing: Direction, turnsAt: Spot, isTaken: (spot: Spot) => boolean) {
    this.building = building;
    this.spot = spot;
    this.facing = facing;
    this.outward = facing;
    this.turnsAt = turnsAt;
    this.isTaken = isTaken;
  }

  isOn(spot: Spot): boolean {
    return isSameSpot(spot, this.spot) || (this.next !== null && isSameSpot(spot, this.next));
  }

  update(ms: number): void {
    if (this.rest > 0) {
      this.rest -= ms;
      return;
    }
    if (!this.next) {
      const ahead = beside(this.spot, this.facing);
      const isFree = this.building.edgeAt(this.spot, this.facing) === 'none' && !this.building.furnitureAt(ahead);
      // Leaves some room, so that the player is never shut in.
      if (this.isAtTurn() || !isFree || this.isTaken(ahead) || this.isTaken(beside(ahead, this.facing))) {
        this.facing = turned(this.facing, 2);
        this.rest = REST_MS;
        return;
      }
      this.next = ahead;
      this.age = 0;
    }
    this.age += ms;
    if (this.age < STEP_MS) return;
    this.spot = this.next;
    this.next = null;
  }

  private isAtTurn(): boolean {
    if (this.facing !== this.outward || !isSameSpot(this.spot, this.turnsAt)) return false;
    let behind = this.spot;
    for (let i = 0; i < 3; i++) {
      behind = beside(behind, turned(this.facing, 2));
      if (this.isTaken(behind)) return false;
    }
    return true;
  }

  /** In tiles, with the middle of a tile at a half. `lift` is the bob of a step. */
  position(): { level: number; x: number; y: number; lift: number } {
    const done = this.next ? this.age / STEP_MS : 0;
    const to = this.next ?? this.spot;
    return {
      level: this.spot.level,
      x: this.spot.x + 0.5 + (to.x - this.spot.x) * done,
      y: this.spot.y + 0.5 + (to.y - this.spot.y) * done,
      lift: Math.abs(Math.sin(done * Math.PI * 2)) * 0.012,
    };
  }
}
