/**
 * What each agent and main session cost in tokens. Adds them to `doc/usage-log.tsv`, as Claude Code deletes its transcripts
 * in time, and prints averages: `npm run usage -- --since 2026-12-29T16:05` compares before with after.
 * `npm run usage -- --window` only shows how much of the 5-hour limit is used, `--at <time>` how much was used then.
 */
import { existsSync, globSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, join } from 'node:path';
import { parseArgs } from 'node:util';
import { average, measure, parseLog, stepsOf, toLog, windowAt, type Row } from './usage-log.ts';

const LOG = join(import.meta.dirname, '../doc/usage-log.tsv');
const MAIN_FOLDER = join(import.meta.dirname, '..').replace(/\/\.claude\/worktrees\/.*$/, '');
// Claude Code keeps a folder for each folder that a session ran in, so every worktree has its own.
const PROJECTS = join(homedir(), '.claude/projects');
const TRANSCRIPTS = join(PROJECTS, MAIN_FOLDER.replace(/[^a-zA-Z0-9]/g, '-'));

function readMeta(transcript: string): { type: string; task: string } {
  const file = transcript.replace(/\.jsonl$/, '.meta.json');
  if (!transcript.includes('/subagents/')) return { type: 'main', task: 'main session' };
  if (!existsSync(file)) return { type: 'unknown', task: '' };
  const { agentType = 'unknown', description = '' } = JSON.parse(readFileSync(file, 'utf8'));
  return { type: agentType, task: description };
}

function updateLog(): Row[] {
  const rows = new Map((existsSync(LOG) ? parseLog(readFileSync(LOG, 'utf8')) : []).map((row) => [row.id, row]));
  for (const file of globSync([`${TRANSCRIPTS}/**/*.jsonl`, `${TRANSCRIPTS}--claude-worktrees-*/**/*.jsonl`])) {
    const row = measure(basename(file, '.jsonl'), readMeta(file), readFileSync(file, 'utf8'));
    if (row) rows.set(row.id, row);
  }
  const sorted = [...rows.values()].sort((a, b) => a.start.localeCompare(b.start));
  // Agents can finish at the same moment, and a half-written log would be read as a whole one.
  const draft = `${LOG}.${process.pid}`;
  writeFileSync(draft, toLog(sorted));
  renameSync(draft, LOG);
  return sorted;
}

/** The least that was used when the limit was reached: 19.0 on 29 December 2026, 20.6 on the 30th. In millions, weighted. */
const LIMIT = 19;
/** What a large agent or a few reviews can cost. */
const RESERVE = 3;
const TWO_DAYS = 48 * 60 * 60_000;

/** Counts all projects, as they share the limit. What is used on other machines or on claude.ai is not counted. */
function describeWindow(now: number): string {
  const files = globSync(`${PROJECTS}/**/*.jsonl`).filter((file) => statSync(file).mtimeMs > now - TWO_DAYS);
  const open = windowAt(now, files.flatMap((file) => stepsOf(readFileSync(file, 'utf8'))));
  if (!open) return `No window is open. About ${LIMIT} M to use.`;
  const used = open.used / 1e6;
  const left = LIMIT - used;
  const until = new Date(open.end).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  const advice = left < RESERVE ? 'LOW: start no review or large agent before the reset.' : 'OK.';
  return `${advice} Used ${used.toFixed(1)} of about ${LIMIT} M, ${Math.max(0, left).toFixed(1)} left. Resets at about ${until}.`;
}

function readDate(text: string): Date {
  const date = new Date(text);
  if (Number.isNaN(date.getTime())) throw new Error(`Not a date: ${text}`);
  return date;
}

const { values } = parseArgs({
  options: { since: { type: 'string' }, quiet: { type: 'boolean', default: false }, window: { type: 'boolean', default: false }, at: { type: 'string' } },
});
if (values.window || values.at !== undefined) {
  console.log(describeWindow(values.at === undefined ? Date.now() : readDate(values.at).getTime()));
} else {
  printAverages(values.since === undefined ? null : readDate(values.since), values.quiet);
}

function printAverages(since: Date | null, isQuiet: boolean): void {
  const rows = updateLog();
  if (isQuiet) return;
  const isAfter = (row: Row) => since !== null && new Date(row.start) >= since;
  console.log('Averages, in thousands of tokens. "cost" weighs them as in doc/usage.md.');
  console.table(average(rows.filter((row) => !isAfter(row))));
  if (since) {
    console.log(`Started since ${since.toISOString()}:`);
    console.table(average(rows.filter(isAfter)));
  }
}
