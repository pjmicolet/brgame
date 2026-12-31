/**
 * What each agent and main session cost in tokens. Adds them to `doc/usage-log.tsv`, as Claude Code deletes its transcripts
 * in time, and prints averages: `npm run usage -- --since 2026-12-29T16:05` compares before with after.
 */
import { existsSync, globSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, join } from 'node:path';
import { parseArgs } from 'node:util';
import { average, measure, parseLog, toLog, type Row } from './usage-log.ts';

const LOG = join(import.meta.dirname, '../doc/usage-log.tsv');
const MAIN_FOLDER = join(import.meta.dirname, '..').replace(/\/\.claude\/worktrees\/.*$/, '');
// Claude Code keeps a folder for each folder that a session ran in, so every worktree has its own.
const TRANSCRIPTS = join(homedir(), '.claude/projects', MAIN_FOLDER.replace(/[^a-zA-Z0-9]/g, '-'));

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

const { values } = parseArgs({ options: { since: { type: 'string' }, quiet: { type: 'boolean', default: false } } });
const since = values.since === undefined ? null : new Date(values.since);
if (since && Number.isNaN(since.getTime())) throw new Error(`Not a date: ${values.since}`);
const rows = updateLog();
if (!values.quiet) {
  const isAfter = (row: Row) => since !== null && new Date(row.start) >= since;
  console.log('Averages, in thousands of tokens. "cost" weighs them as in doc/usage.md.');
  console.table(average(rows.filter((row) => !isAfter(row))));
  if (since) {
    console.log(`Started since ${values.since}:`);
    console.table(average(rows.filter(isAfter)));
  }
}
