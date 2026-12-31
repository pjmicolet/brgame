/** Play whole runs without a player: `npm run simulate -- --runs 500 --seed 1`. */
import { parseArgs } from 'node:util';
import { isValidSeed, simulateGame } from '../src/sim/index.ts';
import { addGroups, emptyGroupStats, reportGroups } from './group-stats.ts';
import { addHardening, emptyHardeningStats, reportHardening } from './hardening-stats.ts';
import { addKillers, emptyKillerStats, reportKillers } from './killer-stats.ts';
import { addRevenge, emptyRevengeStats, reportRevenge } from './revenge-stats.ts';
import { addRun, emptyStats, report } from './stats.ts';

const { values } = parseArgs({
  options: {
    runs: { type: 'string', default: '100' },
    /** The first seed. Each run uses the next one. */
    seed: { type: 'string', default: '0' },
  },
});
const runs = Number(values.runs);
const first = Number(values.seed);
if (!Number.isInteger(runs) || runs < 1 || !isValidSeed(first) || !isValidSeed(first + runs - 1)) {
  console.error('Usage: npm run simulate -- [--runs 100] [--seed 0]');
  process.exit(1);
}

const stats = emptyStats();
const groups = emptyGroupStats();
const revenge = emptyRevengeStats();
const killers = emptyKillerStats();
const hardening = emptyHardeningStats();
const startedAt = performance.now();
for (let i = 0; i < runs; i++) {
  const run = simulateGame(first + i);
  addRun(stats, run);
  addGroups(groups, run);
  addRevenge(revenge, run);
  addKillers(killers, run);
  addHardening(hardening, run);
}
const seconds = (performance.now() - startedAt) / 1000;

console.log(`${runs} runs, seeds ${first} to ${first + runs - 1}\n`);
console.log(report(stats));
console.log(`\n${reportGroups(groups)}`);
console.log(`\n${reportRevenge(revenge)}`);
console.log(`\n${reportKillers(killers)}`);
console.log(`\n${reportHardening(hardening)}`);
console.log(`\nTook ${seconds.toFixed(1)} s, ${((1000 * seconds) / runs).toFixed(0)} ms per run`);
