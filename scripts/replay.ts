/** Play a recorded run up to a moment: `npm run replay -- run.json --at 120`. */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { parseReplay, playReplay } from '../src/sim/index.ts';
import { compareBuild, describe, findMoment, toText } from './replay-report.ts';

const USAGE = 'Usage: npm run replay -- <file> [--at <action number or flag name>] [--json]';

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

function readArgs() {
  try {
    const { values, positionals } = parseArgs({
      allowPositionals: true,
      options: { at: { type: 'string' }, json: { type: 'boolean', default: false } },
    });
    const [file, ...rest] = positionals;
    if (file !== undefined && rest.length === 0) return { file, ...values };
  } catch {
    // An unknown option. The usage says it all.
  }
  return fail(USAGE);
}

function readFile(path: string): string {
  try {
    return readFileSync(path, 'utf8');
  } catch (error) {
    return fail(`Cannot read ${path}: ${(error as Error).message}`);
  }
}

function git(...args: string[]): string | null {
  try {
    const options = { cwd: import.meta.dirname, encoding: 'utf8', stdio: 'pipe' } as const;
    return execFileSync('git', args, options).trim();
  } catch {
    return null;
  }
}

const { file, at, json } = readArgs();
const parsed = parseReplay(readFile(file));
if (!parsed.ok) fail(parsed.error);
const { replay } = parsed;
const moment = findMoment(replay, at);
if (moment === null) {
  const names = replay.flags.map(({ name }) => JSON.stringify(name)).join(', ') || 'none';
  fail(`No moment ${JSON.stringify(at)}. Actions: 0 to ${replay.actions.length}. Flags: ${names}`);
}

const current = { commit: git('rev-parse', 'HEAD') ?? 'unknown', isDirty: git('status', '--porcelain') !== '' };
const summary = describe(replay, moment, playReplay(replay, moment), compareBuild(replay.build, current));
console.log(json ? JSON.stringify(summary, null, 2) : toText(summary));
if (summary.divergence) process.exitCode = 2;
