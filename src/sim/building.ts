import { required } from './assert.ts';
import { DIRECTIONS, nextTile, turned } from './directions.ts';
import type { BuildingPlan, Direction, GridSpot, GridStance, PlanEdge, PlanFurniture, PlanLink } from './types.ts';

export const spotKey = ({ level, x, y }: GridSpot): string => `${level}:${x},${y}`;
export const isSameSpot = (a: GridSpot, b: GridSpot): boolean => a.level === b.level && a.x === b.x && a.y === b.y;
export const beside = (spot: GridSpot, side: Direction): GridSpot => ({ level: spot.level, ...nextTile(spot, side) });

/** By number. */
export const roomKindsOf = <Kind extends string>({ legend }: { legend: Readonly<Record<string, Kind>> }): readonly Kind[] =>
  [...new Set(Object.values(legend))];

/**
 * A building on a grid. Every tile belongs to a room, written as a letter, and thin walls stand
 * wherever two rooms meet. Never part of the state, which holds plain data only.
 */
export class Building {
  readonly plan: BuildingPlan;
  readonly locked: readonly PlanLink[];
  private readonly rooms: readonly string[];
  private readonly links = new Map<string, PlanLink>();
  private readonly furniture = new Map<string, PlanFurniture>();

  /** `locked` are links of the plan that nobody gets through. */
  constructor(plan: BuildingPlan, locked: readonly PlanLink[] = []) {
    this.plan = plan;
    this.locked = locked;
    this.rooms = roomKindsOf(plan);
    for (const link of plan.links) {
      this.links.set(`${spotKey(link)}/${link.side}`, link);
      const isTwoSided = link.kind === 'door' || link.kind === 'opening';
      if (isTwoSided) this.links.set(`${spotKey(beside(link, link.side))}/${turned(link.side, 2)}`, link);
    }
    for (const thing of plan.furniture) this.furniture.set(spotKey(thing), thing);
  }

  /** Kind of room at a tile, or null where the building is solid. */
  roomAt({ level, x, y }: GridSpot): string | null {
    return this.plan.legend[this.plan.levels[level]?.[y]?.[x] ?? '.'] ?? null;
  }

  /** Number of the room that a tile belongs to. */
  roomNumberAt(spot: GridSpot): number {
    return this.rooms.indexOf(required(this.roomAt(spot), `There is no room at ${spotKey(spot)}`));
  }

  furnitureAt(spot: GridSpot): PlanFurniture | null {
    return this.furniture.get(spotKey(spot)) ?? null;
  }

  edgeAt(spot: GridSpot, side: Direction): PlanEdge {
    const link = this.links.get(`${spotKey(spot)}/${side}`);
    if (link) return link;
    const room = this.roomAt(spot);
    return room !== null && room === this.roomAt(beside(spot, side)) ? 'none' : 'wall';
  }

  /** Where a step leads, whoever or whatever may be standing there. Null at a wall, a locked door or a way outside. */
  stepFrom(spot: GridSpot, side: Direction): { to: GridSpot; link: PlanLink | null } | null {
    const edge = this.edgeAt(spot, side);
    if (edge === 'wall') return null;
    if (edge === 'none') return { to: beside(spot, side), link: null };
    if (edge.kind === 'outside' || this.locked.includes(edge)) return null;
    return { to: edge.to ?? beside(spot, side), link: edge };
  }

  spots(): GridSpot[] {
    return this.plan.levels.flatMap((rows, level) =>
      rows.flatMap((row, y) => [...row].map((_, x) => ({ level, x, y })).filter((spot) => this.roomAt(spot) !== null)),
    );
  }

  /** Every free tile that can be walked to, by `spotKey`, with the number of steps. */
  walkFrom(start: GridSpot): Map<string, number> {
    const steps = new Map([[spotKey(start), 0]]);
    const queue: GridSpot[] = [start];
    for (const spot of queue) {
      for (const side of DIRECTIONS) {
        const step = this.stepFrom(spot, side);
        if (!step || this.furnitureAt(step.to) || steps.has(spotKey(step.to))) continue;
        steps.set(spotKey(step.to), (steps.get(spotKey(spot)) as number) + 1);
        queue.push(step.to);
      }
    }
    return steps;
  }

  /** Whether nothing solid is between two neighbours. Closed doors are solid to the eye. */
  private isClear(spot: GridSpot, side: Direction): boolean {
    const edge = this.edgeAt(spot, side);
    return edge === 'none' || (edge !== 'wall' && edge.kind === 'opening');
  }

  /** A straight line from the middle of one tile to the middle of another. Furniture doesn't hide anything. */
  canSee(from: GridSpot, to: GridSpot): boolean {
    if (from.level !== to.level) return false;
    const [across, down] = [Math.abs(to.x - from.x), Math.abs(to.y - from.y)];
    const sideways: Direction = to.x > from.x ? 'east' : 'west';
    const upright: Direction = to.y > from.y ? 'south' : 'north';
    let at = from;
    for (let i = 0, j = 0; i < across || j < down; ) {
      // Which side of the tile the line leaves by, in whole numbers. Zero is exactly through a corner.
      const order = (2 * i + 1) * down - (2 * j + 1) * across;
      if (order === 0) {
        const isRound = (first: Direction, second: Direction) => this.isClear(at, first) && this.isClear(beside(at, first), second);
        if (!isRound(sideways, upright) && !isRound(upright, sideways)) return false;
        at = beside(beside(at, sideways), upright);
        i++;
        j++;
        continue;
      }
      const side = order < 0 ? sideways : upright;
      if (!this.isClear(at, side)) return false;
      at = beside(at, side);
      if (order < 0) i++;
      else j++;
    }
    return true;
  }

  /** Tiles in the quarter that someone is facing, with their own. */
  visibleFrom(stance: GridStance, reach: number): GridSpot[] {
    const { level, facing } = stance;
    const ahead = nextTile({ x: 0, y: 0 }, facing);
    const seen: GridSpot[] = [];
    for (let y = stance.y - reach; y <= stance.y + reach; y++) {
      for (let x = stance.x - reach; x <= stance.x + reach; x++) {
        const [dx, dy] = [x - stance.x, y - stance.y];
        const away = dx * ahead.x + dy * ahead.y;
        const aside = Math.abs(dx * ahead.y) + Math.abs(dy * ahead.x);
        const spot = { level, x, y };
        if (away < aside || away > reach || this.roomAt(spot) === null) continue;
        if (this.canSee(stance, spot)) seen.push(spot);
      }
    }
    return seen;
  }
}
