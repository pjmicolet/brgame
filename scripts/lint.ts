/**
 * Runs oxlint and fails only on what is not in `lint-baseline.json`, the problems from before there was a linter.
 * `npm run lint -- --update` takes what has been fixed out of the baseline.
 */
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { beyond, count, lowered, toJson, total, type Counts, type Finding } from './lint-baseline.ts';

const ROOT = join(import.meta.dirname, '..');
const BASELINE = join(ROOT, 'lint-baseline.json');
const PATHS = ['src', 'scripts', 'tests', 'vite', 'vite.config.ts'];

function runOxlint(): Finding[] {
  const { stdout, stderr, error } = spawnSync('npx', ['--no-install', 'oxlint', '--type-aware', '--format', 'json', ...PATHS], {
    cwd: ROOT,
    encoding: 'utf8',
    maxBuffer: 256 * 1024 * 1024,
  });
  if (error) throw error;
  try {
    return JSON.parse(stdout).diagnostics;
  } catch {
    throw new Error(`oxlint did not run properly:\n${stdout.slice(0, 2000)}\n${stderr.slice(0, 2000)}`);
  }
}

const { values } = parseArgs({ options: { update: { type: 'boolean', default: false } } });
const findings = runOxlint();
const now = count(findings);
const baseline: Counts = JSON.parse(readFileSync(BASELINE, 'utf8'));

const added = beyond(baseline, findings);
for (const { filename, code, message, labels } of added) console.log(`${filename}:${labels[0]?.span.line ?? 1} ${code} ${message}`);

const fixed = total(baseline) - total(lowered(baseline, now));
if (values.update) writeFileSync(BASELINE, toJson(lowered(baseline, now)));
else if (fixed > 0) console.log(`${fixed} fixed since the baseline. Record it with: npm run lint -- --update`);

if (added.length > 0) {
  console.log('These files break the rules above more often than lint-baseline.json allows.');
  process.exitCode = 1;
} else console.log(`Lint: nothing new (${total(now)} known).`);
