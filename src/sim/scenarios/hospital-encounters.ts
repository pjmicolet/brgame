import { CONFIG } from '../config.ts';
import { weighChasing } from '../getaway.ts';
import { HOSPITAL_ROOMS } from '../hospital.ts';
import { deriveRng, RNG_STREAM } from '../rng.ts';
import { playerIn } from '../staging/basics.ts';
import { isFaceOff } from '../staging/meeting.ts';
import { restockHospital } from '../staging/places.ts';
import { enterAmongVisitors } from '../staging/visitors.ts';
import { step } from '../step.ts';
import type { Action, GameState } from '../types.ts';
import { walkFor } from '../ways.ts';
import { AGGRESSIVE, DEVOTED, FEARFUL, KILLER, TIMID, WANTS_NOTHING } from './characters.ts';
import { attacks, comesAlong, isPeaceful, joins, talks } from './dispositions.ts';
import { act, askAlong } from './player-turns.ts';
import { encounter, type Scenario } from './scenario.ts';

const RULES = CONFIG.scenarios;

/** Someone attacks the player deep inside the hospital, in a room with two doors. */
const attackedInHospital = (label: string): Scenario =>
  encounter(label, RULES.dayHours, {
    room: 'basement-corridor',
    healthPercent: 100,
    playerNeeds: 'knife',
    strangerHas: WANTS_NOTHING,
    suits: (state, stranger) =>
      attacks(state, stranger, playerIn(state)) && weighChasing(state, stranger, playerIn(state), 1, true).isYes,
    characters: [KILLER, ...AGGRESSIVE],
    isRight: ({ encounter }) => encounter?.fight?.isSurprise === false,
  });

/** The player runs for the stairs, and whoever attacked them comes after them. */
function runAndBeChased(state: GameState): GameState {
  for (let i = 0; i < RULES.attempts; i++) {
    let attempt = play({ ...state, rng: deriveRng(state.seed, RNG_STREAM.scenarios, 3, i) }, { type: 'flee' });
    if (attempt.encounter) continue;
    for (const action of walkFor(attempt, { type: 'go', room: HOSPITAL_ROOMS.indexOf('stairs') })) {
      if (attempt.encounter === null) attempt = play(attempt, action);
    }
    const isChased = attempt.flights?.some(({ runner, pursuer }) => runner === state.playerId && pursuer !== null) ?? false;
    if (isChased && attempt.encounter === null) return attempt;
  }
  throw new Error(`Seed ${state.seed}: nobody came after the player`);
}

/** The player does something, and then everyone else has their turn. */
function play(state: GameState, action: Action): GameState {
  const result = step(state, action);
  if (!result.ok) throw new Error(`Seed ${state.seed}: ${JSON.stringify(action)} was rejected: ${result.reason}`);
  return result.state;
}

export const HOSPITAL_ENCOUNTERS = {
  'hospital-attacked': attackedInHospital('Hospital: attacked'),
  'hospital-chased': { ...attackedInHospital('Hospital: chased'), then: runAndBeChased },
  'hospital-companion': {
    ...encounter('Hospital: companion', RULES.dayHours, {
      room: 'entrance-hall',
      suits: comesAlong,
      characters: [DEVOTED],
      isRight: isFaceOff,
    }),
    then: (state) => askAlong(act(state, { type: 'talk' })),
  },
  /** Someone who will not talk makes off by one of the doors. */
  'hospital-pursuit': {
    ...encounter('Hospital: they run', RULES.dayHours, {
      room: 'stairs',
      strangerNeeds: 'tinned-food',
      suits: (state, stranger) => isPeaceful(state, stranger) && !talks(state, stranger) && !joins(state, stranger),
      characters: [{ base: 'pacifist', traits: FEARFUL, value: 'family', goal: { kind: 'survive', target: null } }],
      isRight: isFaceOff,
    }),
    then: (state) => act(state, { type: 'talk' }),
  },
  'hospital-visitors': {
    label: 'Hospital: others inside',
    hours: RULES.dayHours,
    needs: 3,
    prepare: (draft) => restockHospital(draft, 'full'),
    set: (draft, rng) =>
      enterAmongVisitors(draft, rng, [
        { kind: 'medicine', character: TIMID, room: 'ward', healthPercent: RULES.woundedPercent },
        { kind: 'ambush', character: KILLER, room: 'pharmacy', healthPercent: 100 },
      ]),
  },
  /** The player hears it from the entrance hall. */
  'pharmacy-break-in': {
    label: 'Pharmacy: break-in',
    hours: RULES.dayHours,
    needs: 2,
    prepare: (draft) => restockHospital(draft, 'full'),
    set: (draft, rng) =>
      enterAmongVisitors(draft, rng, [
        { kind: 'medicine', character: TIMID, room: 'front-corridor', healthPercent: RULES.woundedPercent, weapon: 'axe' },
      ]),
  },
} satisfies Record<string, Scenario>;
