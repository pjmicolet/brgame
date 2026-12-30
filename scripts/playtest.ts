/** Play whole runs with scripted players and record them: `npm run playtest -- --runs 20 --seed 0`. See doc/playtesting.md. */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { isValidSeed } from '../src/sim/index.ts';
import { currentBuild, git } from './git.ts';
import { reportPlaytest, type SavedRun } from './playtest-report.ts';
import { STYLES, testRun } from './test-run.ts';

const USAGE = 'Usage: npm run playtest -- [--runs 20] [--seed 0] [--out <folder>] [--allow-dirty]';

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

function readArgs() {
  try {
    const { values } = parseArgs({
      options: {
        runs: { type: 'string', default: '20' },
        /** The first seed. Each run uses the next one. */
        seed: { type: 'string', default: '0' },
        out: { type: 'string' },
        'allow-dirty': { type: 'boolean', default: false },
      },
    });
    const [runs, first] = [Number(values.runs), Number(values.seed)];
    const isPossible = Number.isInteger(runs) && runs >= 1 && isValidSeed(first) && isValidSeed(first + runs - 1);
    if (isPossible) return { runs, first, out: values.out, isDirtyAllowed: values['allow-dirty'] };
  } catch {
    // An unknown option. The usage says it all.
  }
  return fail(USAGE);
}

/** Such as `replays/playtest-2026-12-30-140512`. */
function newFolder(): string {
  const [day, time = ''] = new Date().toISOString().split('T');
  return join(import.meta.dirname, '..', 'replays', `playtest-${day}-${time.slice(0, 8).replaceAll(':', '')}`);
}

const { runs, first, out, isDirtyAllowed } = readArgs();
const build = currentBuild();
if (build.isDirty && !isDirtyAllowed) {
  fail('There are uncommitted changes, so no commit would tell what was played. Commit them, or use --allow-dirty.');
}
const notes = git('rev-parse', 'origin/main') === build.commit ? [] : ['NOTE: this commit is not origin/main, as last fetched.'];

const folder = out === undefined ? newFolder() : resolve(out);
mkdirSync(folder, { recursive: true });
const startedAt = performance.now();
const styles = Object.entries(STYLES);
const saved: SavedRun[] = [];
const failures: string[] = [];
for (let i = 0; i < runs; i++) {
  const seed = first + i;
  const [style, policy] = styles[i % styles.length] as (typeof styles)[number];
  const file = join(folder, `${style}-${seed}.json`);
  try {
    const run = testRun(build, seed, { policy });
    writeFileSync(file, JSON.stringify(run.replay));
    saved.push({ ...run, style, file: relative(process.cwd(), file) });
  } catch (error) {
    failures.push(`seed ${seed} (${style}): ${String(error)}`);
  }
}
if (failures.length > 0) notes.push(`FAILED: ${failures.length} runs could not start or be saved. The first: ${failures[0]}`);
const seconds = (performance.now() - startedAt) / 1000;
console.log(reportPlaytest(build, saved, [...notes, `took ${seconds.toFixed(0)} s`]));
