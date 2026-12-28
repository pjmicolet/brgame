import { CONFIG } from './config.ts';
import { weighAnswering, weighTalking } from './encounters.ts';
import type { Npc } from './factors.ts';
import { ROOMS, type IndoorRoomKind } from './furniture.ts';
import { deriveRng, RNG_STREAM, type Rng } from './rng.ts';
import { weighJoining } from './social.ts';
import {
  buildUntilThereIs,
  letTimePass,
  meetStranger,
  playerIn,
  standInRoom,
  standOutside,
  type Meeting,
} from './staging.ts';
import { copyState } from './step.ts';
import type { Contestant, DraftState, GameState, Traits } from './types.ts';
import { bestWeapon, weighAttacking } from './violence.ts';

/**
 * Situations to start in, for trying things out without playing towards them. To add one, add an
 * entry to `ALL`. It may only set up a state that ordinary play could have led to.
 */
interface Scenario {
  /** For a menu. */
  label: string;
  /** Hours that the others have been out by then. Less than a day. */
  hours: number;
  /** Since the player last slept, if not since the start. */
  awakeHours?: number;
  /** Changes to the island before anyone sets out. */
  prepare?: (draft: DraftState, rng: Rng) => void;
  /** Put the player in place. It is their turn when this is done. */
  set: (draft: DraftState, rng: Rng) => DraftState;
  /** Does not work without someone besides the player. */
  needsOthers?: true;
}

const RULES = CONFIG.scenarios;

const TRUSTING: Traits = { loyal: 70, generous: 85, bold: 50, calm: 75, trusting: 95, honest: 90 };
const FEARFUL: Traits = { loyal: 40, generous: 35, bold: 15, calm: 15, trusting: 5, honest: 40 };
const RUTHLESS: Traits = { loyal: 20, generous: 5, bold: 95, calm: 60, trusting: 5, honest: 10 };

const KILLER = { traits: RUTHLESS, value: 'own-life', goal: { kind: 'survive', target: null } } as const;
/** From someone who would attack almost anyone to someone who only just would. */
const AGGRESSIVE = [5, 30, 60, 90].flatMap((generous) =>
  Array.from({ length: 19 }, (_, i) => ({
    traits: { ...RUTHLESS, generous, bold: 95 - 5 * i },
    value: 'family',
    goal: { kind: 'survive', target: null },
  }) as const),
);

const attacks = (state: GameState, stranger: Npc, player: Contestant): boolean =>
  weighAttacking(state, stranger, player).isYes;
/** What decides whether someone is hostile, whatever the player happens to carry. */
const unarmed = (state: GameState): Contestant => ({ ...playerIn(state), items: [] });
const isPeaceful = (state: GameState, stranger: Npc): boolean =>
  !attacks(state, stranger, playerIn(state)) && !attacks(state, stranger, unarmed(state));
const talks = (state: GameState, stranger: Npc): boolean =>
  weighTalking(stranger, playerIn(state), state.time).isYes;
const joins = (state: GameState, stranger: Npc): boolean =>
  weighJoining(stranger, [playerIn(state)], state.time).isYes;

/** Both have noticed each other, and nobody has done anything yet. */
const isFaceOff = ({ encounter }: GameState): boolean => encounter?.stage === 'face-off' && !encounter.cameToTalk;

const encounter = (label: string, hours: number, meeting: Meeting, awakeHours?: number): Scenario => ({
  label,
  hours,
  ...(awakeHours !== undefined && { awakeHours }),
  needsOthers: true,
  set: (draft, rng) => meetStranger(draft, rng, meeting),
});

/** They attack, but the player has seen it coming and moves first. */
const fight = (label: string, healthPercent: number): Scenario =>
  encounter(label, RULES.dayHours, {
    healthPercent,
    playerNeeds: 'knife',
    suits: (state, stranger) => attacks(state, stranger, playerIn(state)),
    characters: [KILLER],
    isRight: ({ encounter }) => encounter?.fight?.isSurprise === false,
  });

const { unhurtFrom, hurtFrom, badlyHurtFrom } = CONFIG.encounters.looks;

const roomScenarios = Object.fromEntries(
  (Object.keys(ROOMS) as IndoorRoomKind[]).map((kind): [string, Scenario] => [
    `room-${kind}`,
    {
      label: `Room: ${kind.replace('-', ' ')}`,
      hours: RULES.dayHours,
      prepare: (draft, rng) => buildUntilThereIs(draft, rng, kind),
      set: (draft, rng) => {
        standInRoom(draft, rng, kind);
        return draft;
      },
    },
  ]),
) as Record<`room-${IndoorRoomKind}`, Scenario>;

const outside = (draft: DraftState, rng: Rng): DraftState => {
  standOutside(draft, rng);
  return draft;
};

const ALL = {
  'meet-friendly': encounter('Meet: friendly', RULES.dayHours, {
    suits: (state, stranger) =>
      isPeaceful(state, stranger) &&
      talks(state, stranger) &&
      joins(state, stranger) &&
      weighAnswering(stranger, playerIn(state), 'name', state.time).isYes,
    characters: [{ traits: TRUSTING, value: 'fairness', goal: { kind: 'company', target: null } }],
    isRight: isFaceOff,
  }),
  'meet-wary': encounter('Meet: wary', RULES.dayHours, {
    strangerNeeds: 'tinned-food',
    suits: (state, stranger) =>
      isPeaceful(state, stranger) && !talks(state, stranger) && !joins(state, stranger),
    characters: [{ traits: FEARFUL, value: 'no-killing', goal: { kind: 'survive', target: null } }],
    isRight: isFaceOff,
  }),
  /**
   * Someone hostile attacks as soon as they notice the player, unless they think they would lose.
   * This one would attack the player, if it were not for the gun.
   */
  'meet-hostile': encounter('Meet: hostile, armed', RULES.dayHours, {
    healthPercent: 100,
    strangerNeeds: 'knife',
    playerNeeds: 'gun',
    suits: (state, stranger) =>
      bestWeapon(stranger) !== null &&
      attacks(state, stranger, unarmed(state)) &&
      !attacks(state, stranger, playerIn(state)),
    characters: AGGRESSIVE,
    isRight: isFaceOff,
  }),
  'meet-unaware': encounter('Meet: has not seen you', RULES.dayHours, {
    strangerDoes: { type: 'rest' },
    suits: () => true,
    characters: [],
    isRight: ({ encounter }) => encounter?.stage === 'spotted',
  }),
  'fight-unhurt': fight('Fight: unhurt', 100),
  'fight-hurt': fight('Fight: hurt', (unhurtFrom + hurtFrom) / 2),
  'fight-badly-hurt': fight('Fight: badly hurt', (hurtFrom + badlyHurtFrom) / 2),
  'fight-barely-standing': fight('Fight: barely standing', badlyHurtFrom / 2),
  'attacked-asleep': encounter(
    'Attacked in your sleep',
    RULES.asleepHours,
    {
      sleptHours: RULES.sleptHours,
      suits: (state, stranger) => attacks(state, stranger, playerIn(state)),
      characters: [KILLER],
      isRight: ({ encounter }) => encounter?.fight?.isSurprise === true,
    },
    RULES.asleepHours - RULES.sleptHours,
  ),
  ...roomScenarios,
  night: { label: 'Night, outdoors', hours: RULES.nightHours, set: outside },
  'before-dawn': {
    label: 'Just before dawn',
    hours: CONFIG.time.hoursPerDay - RULES.beforeDawnMinutes / 60,
    awakeHours: RULES.beforeDawnAwakeHours,
    set: outside,
  },
} satisfies Record<string, Scenario>;

export type ScenarioId = keyof typeof ALL;

/** Every scenario, in the order for a menu. Pass the id to `createGame` as an option. */
export const SCENARIOS: readonly { id: ScenarioId; label: string }[] = Object.entries(ALL).map(
  ([id, { label }]) => ({ id: id as ScenarioId, label }),
);

/** Whether a value that may come from anywhere is the id of a scenario. */
export const isScenario = (value: unknown): value is ScenarioId =>
  typeof value === 'string' && Object.hasOwn(ALL, value);

/** Why a game cannot start in this scenario, or null if it can. */
export function checkScenario(id: ScenarioId, contestants: number = CONFIG.cast.size): string | null {
  if (!isScenario(id)) return `Unknown scenario: ${JSON.stringify(id)}`;
  const { needsOthers }: Scenario = ALL[id];
  return needsOthers && contestants < 2 ? `Scenario "${id}" needs more than one contestant` : null;
}

/** Turn a run that has yet to start into one that is in the middle of a scenario. */
export function setScene(start: GameState, id: ScenarioId): GameState {
  const { hours, awakeHours = hours, prepare, set }: Scenario = ALL[id];
  const rng = deriveRng(start.seed, RNG_STREAM.scenarios, 0);
  const draft = copyState(start);
  prepare?.(draft, rng);
  return set(letTimePass(draft, hours, awakeHours), rng);
}
