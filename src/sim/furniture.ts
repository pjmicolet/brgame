import type { ItemKind, PlaceKind, RoomKind, ThingKind } from './types.ts';

/** What kinds of places, rooms and things there are, and which belong together. */

export interface ThingTraits {
  /** What is most likely to be kept in it. Empty if it never holds anything. */
  suits: readonly ItemKind[];
  /** Hangs on or stands against a wall, rather than on the floor. */
  isOnWall: boolean;
  /** Big enough to hide in or behind. For milestone 2. */
  canHide: boolean;
}

const thing = (
  suits: readonly ItemKind[],
  { isOnWall = false, canHide = false }: Partial<ThingTraits> = {},
): ThingTraits => ({ suits, isOnWall, canHide });

const ON_WALL = { isOnWall: true };
const HIDE = { canHide: true };

export const THINGS: Readonly<Record<ThingKind, ThingTraits>> = {
  'window': thing([], ON_WALL),
  'back-door': thing([], ON_WALL),
  papers: thing([]),
  cupboard: thing(['food'], ON_WALL),
  shelf: thing(['food', 'tool'], ON_WALL),
  fridge: thing(['food']),
  drawers: thing(['weapon', 'tool']),
  sink: thing(['food']),
  table: thing(['food', 'weapon']),
  bed: thing(['weapon'], HIDE),
  wardrobe: thing(['weapon', 'tool'], HIDE),
  sofa: thing(['food'], HIDE),
  cabinet: thing(['food', 'tool'], ON_WALL),
  desk: thing(['tool', 'weapon'], HIDE),
  counter: thing(['food'], HIDE),
  crate: thing(['food', 'weapon'], HIDE),
  sacks: thing(['food']),
  toolbox: thing(['weapon', 'tool']),
  workbench: thing(['weapon', 'tool'], HIDE),
  curtain: thing(['tool'], HIDE),
  bush: thing(['food'], HIDE),
  'fallen-log': thing(['food'], HIDE),
  tracks: thing(['food']),
  'disturbed-earth': thing(['weapon', 'food']),
  'hollow-tree': thing(['weapon', 'food'], HIDE),
  undergrowth: thing(['food'], HIDE),
  'tall-grass': thing(['food'], HIDE),
  'stone-pile': thing(['weapon', 'food']),
  ditch: thing(['weapon', 'food'], HIDE),
  scarecrow: thing(['weapon', 'food']),
  'fruit-tree': thing(['food']),
  driftwood: thing([]),
  'rock-pool': thing([]),
  seaweed: thing([]),
  boulder: thing([], HIDE),
  burrow: thing([]),
};

export interface RoomPlan {
  /** Always there. */
  has: readonly ThingKind[];
  /** The rest is picked from these. */
  mayHave: readonly ThingKind[];
}

export const ROOMS: Readonly<Record<Exclude<RoomKind, 'outdoors'>, RoomPlan>> = {
  'living-room': { has: ['sofa', 'cabinet'], mayHave: ['shelf', 'table', 'drawers', 'papers', 'desk'] },
  kitchen: { has: ['cupboard', 'fridge'], mayHave: ['sink', 'table', 'drawers', 'shelf', 'sacks'] },
  bedroom: { has: ['bed', 'wardrobe'], mayHave: ['drawers', 'desk', 'papers', 'shelf', 'crate'] },
  'shop-floor': { has: ['counter', 'shelf'], mayHave: ['shelf', 'crate', 'fridge', 'cabinet', 'papers'] },
  storeroom: { has: ['crate', 'shelf'], mayHave: ['sacks', 'crate', 'toolbox', 'cupboard', 'papers'] },
  'waiting-room': { has: ['counter', 'sofa'], mayHave: ['cabinet', 'papers', 'table', 'shelf'] },
  ward: { has: ['bed', 'curtain'], mayHave: ['bed', 'cabinet', 'drawers', 'sink', 'papers'] },
  office: { has: ['desk', 'drawers'], mayHave: ['cabinet', 'papers', 'shelf', 'wardrobe', 'crate'] },
  workshop: { has: ['workbench', 'toolbox'], mayHave: ['crate', 'shelf', 'drawers', 'sacks', 'cupboard'] },
};

export type IndoorRoomKind = keyof typeof ROOMS;

/** Buildings in lots. The first room is where people come in, and leads to all the others. */
export const BUILDINGS = {
  house: ['living-room', 'kitchen', 'bedroom', 'storeroom'],
  shop: ['shop-floor', 'storeroom', 'office'],
  clinic: ['waiting-room', 'ward', 'office'],
  workshop: ['workshop', 'storeroom', 'office'],
  farmhouse: ['kitchen', 'bedroom', 'storeroom'],
} as const satisfies Partial<Record<PlaceKind, readonly IndoorRoomKind[]>>;

export type BuildingKind = keyof typeof BUILDINGS;
export type OutdoorKind = Exclude<PlaceKind, BuildingKind>;

export const SCENERY: Readonly<Record<OutdoorKind, RoomPlan>> = {
  cache: {
    has: ['crate', 'disturbed-earth'],
    mayHave: ['undergrowth', 'stone-pile', 'hollow-tree', 'fallen-log', 'tracks', 'bush'],
  },
  'food-source': {
    has: ['fruit-tree', 'bush'],
    mayHave: ['fruit-tree', 'undergrowth', 'tall-grass', 'fallen-log', 'bush', 'tracks'],
  },
  forest: {
    has: ['bush', 'fallen-log'],
    mayHave: ['tracks', 'disturbed-earth', 'hollow-tree', 'undergrowth', 'bush', 'stone-pile'],
  },
  field: {
    has: ['tall-grass', 'ditch'],
    mayHave: ['tracks', 'disturbed-earth', 'scarecrow', 'stone-pile', 'bush', 'tall-grass'],
  },
  beach: {
    has: ['driftwood', 'rock-pool'],
    mayHave: ['rock-pool', 'seaweed', 'boulder', 'driftwood', 'seaweed'],
  },
  hill: { has: ['boulder', 'burrow'], mayHave: ['burrow', 'boulder', 'stone-pile', 'burrow', 'boulder'] },
};
