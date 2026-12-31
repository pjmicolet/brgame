import { CONFIG } from './config.ts';
import { deriveRng, RNG_STREAM } from './rng.ts';
import { COLLARS } from './scenarios/collars.ts';
import { FIGHTS } from './scenarios/fights.ts';
import { HARBOUR_SCENES } from './scenarios/harbour.ts';
import { HOSPITAL_ENCOUNTERS } from './scenarios/hospital-encounters.ts';
import { MEETINGS } from './scenarios/meetings.ts';
import { NIGHTS } from './scenarios/nights.ts';
import { PLACES } from './scenarios/places.ts';
import { PLUGGED } from './scenarios/plugged.ts';
import { REVENGE } from './scenarios/revenge.ts';
import type { Scenario } from './scenarios/scenario.ts';
import { TALKS } from './scenarios/talks.ts';
import { THREATS } from './scenarios/threats.ts';
import { letTimePass } from './staging/basics.ts';
import { copyState } from './step.ts';
import type { GameState } from './types.ts';

const ALL = {
  ...MEETINGS,
  ...FIGHTS,
  ...TALKS,
  ...PLACES,
  ...COLLARS,
  ...HARBOUR_SCENES,
  ...HOSPITAL_ENCOUNTERS,
  ...REVENGE,
  ...THREATS,
  ...NIGHTS,
  ...PLUGGED,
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
  const { needs = 1 }: Scenario = ALL[id];
  return contestants < needs ? `Scenario "${id}" needs at least ${needs} contestants` : null;
}

/** Turn a run that has yet to start into one that is in the middle of a scenario. */
export function setScene(start: GameState, id: ScenarioId): GameState {
  const { hours, awakeHours = hours, prepare, set, then = (state) => state }: Scenario = ALL[id];
  const rng = deriveRng(start.seed, RNG_STREAM.scenarios, 0);
  const draft = copyState(start);
  prepare?.(draft, rng);
  return then(set(letTimePass(draft, hours, awakeHours), rng));
}
