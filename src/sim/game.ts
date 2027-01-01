import { hoursToTicks } from './clock.ts';
import { createCast, type Person } from './cast.ts';
import { CONFIG } from './config.ts';
import { earlierTraces } from './large-loot.ts';
import { generateIsland } from './island.ts';
import { appointKillers } from './killers.ts';
import { createItem, drawWeighted } from './items.ts';
import { createCharacters, type Character } from './character.ts';
import { createPasts } from './pasts.ts';
import { createMind } from './npc.ts';
import { createRng, RNG_STREAM, shuffle } from './rng.ts';
import { playNpcs } from './step.ts';
import { checkScenario, setScene, type ScenarioId } from './scenarios.ts';
import { drawZones } from './zones.ts';
import type { Contestant, ContestantId, GameState, Past, Position } from './types.ts';

const PLAYER_ID: ContestantId = 0;

export function createContestant(id: ContestantId, position: Position): Contestant {
  const { name, age, sex, maxHealth, stat } = CONFIG.contestant;
  return {
    id,
    name,
    age,
    sex,
    ties: [],
    mind: null,
    departsAt: 0,
    position,
    health: maxHealth,
    maxHealth,
    stats: { conversation: stat, fighting: stat, survival: stat },
    items: [],
    location: null,
    discovered: [],
    fatigue: 0,
    nourishedUntil: hoursToTicks(CONFIG.hunger.fullHours),
    activity: null,
    collar: 'live',
    death: null,
  };
}

export interface GameOptions {
  /** How many contestants to create, the player included. */
  contestants?: number;
  /** Start in a certain situation instead of at the beginning, for trying things out. See `SCENARIOS`. */
  scenario?: ScenarioId;
}

/**
 * Start a run. `seed` is a 32-bit unsigned integer. The clock stands at the moment the player is
 * sent out of the base, and whoever left before them has already been on the move.
 */
export function createGame(seed: number, options: GameOptions = {}): GameState {
  const { scenario } = options;
  if (scenario === undefined) return playNpcs(setUpGame(seed, options)).state;
  const problem = checkScenario(scenario, options.contestants);
  if (problem !== null) throw new RangeError(problem);
  return setScene(setUpGame(seed, options), scenario);
}

/**
 * Play a whole run without anyone at the controls: the player is an NPC like the others, and the
 * run goes on without them if they die. Normal play never does this.
 */
export function simulateGame(seed: number, options: Pick<GameOptions, 'contestants'> = {}): GameState {
  return playNpcs(setUpSimulation(seed, options)).state;
}

/** The start of a run in which the player is an NPC like the others. */
export function setUpSimulation(seed: number, options: Pick<GameOptions, 'contestants'> = {}): GameState {
  const start = setUpGame(seed, options);
  const rng = createRng(seed, RNG_STREAM.spectator);
  const contestants = start.contestants.map((c) => {
    if (c.mind) return c;
    const character = createCharacters(rng, [c])[0] as Character;
    const [past] = createPasts(rng, [c], [character]) as [Past];
    return { ...c, mind: createMind(character, past, c.departsAt) };
  });
  return { ...start, contestants, outlivesPlayer: true };
}

/** The run as it stands before anyone has left the base, except whoever goes first. */
export function setUpGame(seed: number, options: GameOptions = {}): GameState {
  const { contestants: count = CONFIG.cast.size } = options;
  if (!Number.isInteger(count) || count < 1) throw new RangeError(`Bad contestant count: ${count}`);
  const { map, sites, start } = generateIsland(seed);
  const rng = createRng(seed, RNG_STREAM.play);
  const everyone = createContestants(seed, count, start);
  const announced = drawZones({ seed, map, sites }, [], 2);
  const state: GameState = {
    seed,
    rng,
    time: 0,
    playerId: PLAYER_ID,
    map,
    sites,
    foraged: [],
    traces: {},
    // A scenario brings its own killer if it is about one.
    contestants: options.scenario === undefined ? appointKillers(seed, everyone) : everyone,
    zones: { active: [], announced },
    contacts: [],
    fights: [],
    meetings: [],
    groups: [],
    encounter: null,
    sightings: [],
    acquaintances: [],
    talks: [],
    heard: [],
    goals: [],
    inquiries: [],
    warnings: [],
    accusations: [],
    rumours: [],
    seenDead: [],
    killings: [],
    companionNews: [],
    history: [],
    outlivesPlayer: false,
    outcome: null,
  };
  return { ...state, traces: earlierTraces(state) };
}

/** Give everyone a bag and a random place in the order of departure. The first leaves at once. */
function createContestants(seed: number, count: number, base: Position): Contestant[] {
  const { departureGapMinutes, food } = CONFIG.start;
  const setup = createRng(seed, RNG_STREAM.setup);
  const places = Array.from({ length: count }, (_, place) => place);
  shuffle(setup, places);

  const castRng = createRng(seed, RNG_STREAM.cast);
  const cast = createCast(castRng, count, PLAYER_ID);
  const [player, ...others] = cast;
  // Apart, because the player's goes unused and must not take up one of the numbers.
  const characters = [...createCharacters(castRng, [player as Person]), ...createCharacters(castRng, others)];
  const pasts = createPasts(createRng(seed, RNG_STREAM.pasts), cast, characters);
  return cast.map((person, id) => {
    const departsAt = (places[id] as number) * hoursToTicks(departureGapMinutes / 60);
    const contestant = createContestant(id, base);
    const npc = { ...person, health: person.maxHealth, mind: createMind(characters[id] as Character, pasts[id] as Past, departsAt) };
    return {
      ...contestant,
      ...(id === PLAYER_ID ? {} : npc),
      departsAt,
      items: [
        ...Array.from({ length: food }, () => createItem('bread', id)),
        createItem(drawWeighted(setup, CONFIG.items.bag), id),
      ],
    };
  });
}

/** Everyone's id, from the first to leave the base to the last. */
export function departureOrder({ contestants }: GameState): ContestantId[] {
  return [...contestants].sort((a, b) => a.departsAt - b.departsAt || a.id - b.id).map(({ id }) => id);
}
