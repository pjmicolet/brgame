import type { Direction } from './actions.ts';

/** A tile inside a building. `y` grows southwards. */
export interface GridSpot {
  level: number;
  x: number;
  y: number;
}

export interface GridStance extends GridSpot {
  facing: Direction;
}

/** A way through the wall on one side of a tile. Doors and openings work from both sides. */
export interface PlanLink extends GridSpot {
  side: Direction;
  /** Stairs lead to another place in the plan, and `outside` leads out of the building. */
  kind: 'door' | 'opening' | 'stairs' | 'outside';
  /** What it is made of. Only for drawing. */
  look: string;
  /** For stairs: where they come out. */
  to?: GridStance;
}

export interface PlanFurniture extends GridSpot {
  kind: string;
}

export interface BuildingPlan {
  /**
   * Kind of room for each letter. A dot is solid. Rooms are numbered in this order, starting with the one that
   * people come in by.
   */
  legend: Readonly<Record<string, string>>;
  /** Rows of letters from north to south, for each floor. */
  levels: readonly (readonly string[])[];
  links: readonly PlanLink[];
  /** Takes up its tile. */
  furniture: readonly PlanFurniture[];
  start: GridStance;
}

export type PlanEdge = 'none' | 'wall' | PlanLink;
