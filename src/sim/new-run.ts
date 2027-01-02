import { hoursToTicks } from './clock.ts';
import { CONFIG } from './config.ts';
import { earlierTraces } from './large-loot.ts';
import { createRng, RNG_STREAM } from './rng.ts';
import type { Contestant, ContestantId, GameState, Position } from './types.ts';

/** What every run starts with, on an island or in a small scene. */

export const PLAYER_ID: ContestantId = 0;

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

type Setting = Pick<GameState, 'time' | 'map' | 'sites' | 'contestants' | 'zones' | 'hasNoNewZones' | 'aliveElsewhere'>;

/** A run in which nothing has happened yet. */
export function createState(seed: number, setting: Setting): GameState {
  const state: GameState = {
    ...setting,
    seed,
    rng: createRng(seed, RNG_STREAM.play),
    playerId: PLAYER_ID,
    foraged: [],
    traces: {},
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
