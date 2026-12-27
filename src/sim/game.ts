import { hoursToTicks } from './clock.ts';
import { CONFIG } from './config.ts';
import { generateIsland } from './island.ts';
import { createItem, drawWeighted } from './items.ts';
import { createRng, RNG_STREAM, shuffle, type Rng } from './rng.ts';
import { drawZones, permanentZones } from './zones.ts';
import type { Contestant, ContestantId, GameState, Position } from './types.ts';

const PLAYER_ID: ContestantId = 0;

export function createContestant(id: ContestantId, position: Position): Contestant {
  const { maxHealth, stat } = CONFIG.contestant;
  return {
    id,
    departsAt: 0,
    position,
    health: maxHealth,
    maxHealth,
    stats: { conversation: stat, fighting: stat, survival: stat },
    items: [],
    discovered: [],
    fatigue: 0,
    nourishedUntil: hoursToTicks(CONFIG.hunger.fullHours),
    activity: null,
    collar: 'live',
    death: null,
  };
}

export interface GameOptions {
  /** How many contestants to create, the player included. Only the player by default. */
  contestants?: number;
}

/** Start a run. `seed` is a 32-bit unsigned integer. */
export function createGame(seed: number, { contestants: count = 1 }: GameOptions = {}): GameState {
  if (!Number.isInteger(count) || count < 1) throw new RangeError(`Bad contestant count: ${count}`);
  const { map, sites, start } = generateIsland(seed);
  const rng = createRng(seed, RNG_STREAM.play);
  const announced = drawZones(rng, map, [], 2, permanentZones(sites));
  return {
    seed,
    rng,
    time: 0,
    playerId: PLAYER_ID,
    map,
    sites,
    foraged: [],
    contestants: sendOut(createRng(seed, RNG_STREAM.setup), count, start),
    zones: { active: [], announced },
    outcome: null,
  };
}

/** Give everyone a bag and a random place in the order of departure. The first leaves at once. */
function sendOut(rng: Rng, count: number, base: Position): Contestant[] {
  const { departureGapMinutes, food } = CONFIG.start;
  const places = Array.from({ length: count }, (_, place) => place);
  shuffle(rng, places);
  return places.map((place, id) => ({
    ...createContestant(id, base),
    departsAt: place * hoursToTicks(departureGapMinutes / 60),
    items: [
      ...Array.from({ length: food }, () => createItem('bread', id)),
      createItem(drawWeighted(rng, CONFIG.items.bag), id),
    ],
  }));
}

/** Everyone's id, from the first to leave the base to the last. */
export function departureOrder({ contestants }: GameState): ContestantId[] {
  return [...contestants].sort((a, b) => a.departsAt - b.departsAt || a.id - b.id).map(({ id }) => id);
}
