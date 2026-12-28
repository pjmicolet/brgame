import { isScenario, isValidSeed, type Replay, type ScenarioId } from '../sim/index.ts';

/** The seed given in the page address (`?seed=123`), or a random one if there is none usable. */
export const chooseSeed = (search: string): number => givenSeed(search) ?? randomSeed();

export function givenSeed(search: string): number | null {
  const given = new URLSearchParams(search).get('seed')?.trim() ?? '';
  const seed = Number(given);
  return given !== '' && isValidSeed(seed) ? seed : null;
}

export const randomSeed = (): number => crypto.getRandomValues(new Uint32Array(1))[0] as number;

/** The page address with a seed in it, so that loading it again gives the same island. */
export function withSeed(search: string, seed: number): string {
  const query = new URLSearchParams(search);
  query.set('seed', String(seed));
  return `?${query}`;
}

/** Number of contestants asked for in the page address (`?contestants=5`), for trying things out. */
export function chooseContestants(search: string): number | null {
  const count = Number(new URLSearchParams(search).get('contestants'));
  return Number.isInteger(count) && count > 0 ? count : null;
}

/** What the page address asks for: an ordinary game, the debug menu (`?debug`) or a scenario (`?scenario=night`). */
export type Asked =
  | { type: 'game' }
  /** `unknown` is what was given for a scenario, if there is no such one. */
  | { type: 'menu'; unknown: string | null }
  | { type: 'scenario'; id: ScenarioId };

export function readAsked(search: string): Asked {
  const query = new URLSearchParams(search);
  const id = query.get('scenario')?.trim() ?? null;
  if (isScenario(id)) return { type: 'scenario', id };
  return id !== null || query.has('debug') ? { type: 'menu', unknown: id } : { type: 'game' };
}

/** The page address for a scenario, or for the debug menu. Without a seed, loading it gives a new island. */
export function withScenario(search: string, id: ScenarioId | null, seed: number | null): string {
  const query = new URLSearchParams(search);
  for (const name of ['debug', 'scenario', 'seed']) query.delete(name);
  if (id) query.set('scenario', id);
  else query.set('debug', '');
  if (seed !== null) query.set('seed', String(seed));
  return `?${query}`.replace('debug=', 'debug');
}

/** Whether a recording is of the run that the page address asks for, or it asks for none. */
export function matchesAddress(search: string, { seed, options }: Pick<Replay, 'seed' | 'options'>): boolean {
  const asked = readAsked(search);
  if (asked.type === 'menu') return false;
  const scenario = asked.type === 'scenario' ? asked.id : undefined;
  if (scenario !== options.scenario) return false;
  const given = givenSeed(search);
  const contestants = options.contestants ?? null;
  return (given === null || given === seed) && chooseContestants(search) === contestants;
}
