/**
 * How often and how soon someone out for revenge finds a player who keeps to one place:
 * `node scripts/hunted.ts --runs 30 --seed 0`. The player neither tires nor starves, their collar does
 * not go off, and they avoid everyone else.
 */
import { parseArgs } from 'node:util';
import { CONFIG, createGame, encounterChoices, step, type Action, type GameState, type ScenarioId } from '../src/sim/index.ts';

const HOUR = CONFIG.time.ticksPerHour;
const LONGEST = 96 * HOUR;
const { values } = parseArgs({ options: { runs: { type: 'string', default: '30' }, seed: { type: 'string', default: '0' } } });
const [runs, first] = [Number(values.runs), Number(values.seed)];

const spared = (state: GameState): GameState => ({
  ...state,
  contestants: state.contestants.map((one) =>
    one.id === state.playerId ? { ...one, health: one.maxHealth, fatigue: 0, collar: 'disarmed', nourishedUntil: state.time + LONGEST } : one,
  ),
});

function avoid(state: GameState): Action {
  const choices = encounterChoices(state);
  for (const type of ['walk-away', 'hide', 'flee', 'accept-truce']) {
    const choice = choices.find((one) => one.type === type);
    if (choice) return choice;
  }
  return choices[0] ?? { type: 'rest' };
}

/** Hours until they were found, or how it ended otherwise. */
function trial(seed: number, scenario: ScenarioId): number | string {
  let state = createGame(seed, { scenario });
  const { time: start, playerId } = state;
  const isAfterPlayer = ({ contestants }: GameState, id: number) => contestants[id]?.mind?.goal?.target === playerId && contestants[id]?.mind?.revenge;
  const hunter = state.contestants.findIndex(({ id }) => isAfterPlayer(state, id));
  while (state.outcome === null && state.time < start + LONGEST) {
    const found = state.history.find(({ who, type, with: [target] }) => who === hunter && type === 'found-target' && target === playerId);
    if (found) return (found.time - start) / HOUR;
    const death = state.contestants[hunter]?.death;
    if (death) return `died: ${death.cause}`;
    if (!isAfterPlayer(state, hunter)) return 'gave up';
    const result = step(spared(state), avoid(state));
    if (!result.ok) throw new Error(`Seed ${seed}: ${result.reason}`);
    ({ state } = result);
  }
  return 'still looking';
}

for (const scenario of ['hunted-far', 'hunted-near'] as const) {
  const results = Array.from({ length: runs }, (_, i) => trial(first + i, scenario));
  const hours = results.filter((one) => typeof one === 'number').sort((a, b) => a - b);
  const others = results.filter((one) => typeof one === 'string');
  const within = (most: number) => hours.filter((one) => one <= most).length;
  const middle = hours[Math.floor(hours.length / 2)];
  console.log(`${scenario}: found ${hours.length} of ${runs}, ${within(24)} within a day and ${within(48)} within two, after ${middle?.toFixed(1) ?? '-'} h`);
  for (const how of new Set(others)) console.log(`  ${how}: ${others.filter((one) => one === how).length}`);
}
