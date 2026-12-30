import type { Build } from '../src/sim/index.ts';
import { KINDS, type Kind } from './run-flags.ts';
import type { TestRun } from './test-run.ts';

export interface SavedRun extends TestRun {
  style: string;
  /** As to be given to `npm run replay`. */
  file: string;
}

/** Runs that get a line. The rest are only counted, so that the summary stays short. */
const MOST_RUNS = 30;
/** Of each kind of flag. */
const MOST_FLAGS = 3;
const MOST_LETTERS = 220;
/** Actions to read before the moment of a flag that has no stretch of its own. */
const LEAD_UP = 8;

export function reportPlaytest(build: Build, runs: readonly SavedRun[], notes: readonly string[]): string {
  const seeds = runs.map(({ replay }) => replay.seed);
  const lines = [
    `PLAYTEST: ${runs.length} runs, seeds ${seeds[0]} to ${seeds.at(-1)}`,
    `commit: ${build.commit}${build.isDirty ? ' WITH UNCOMMITTED CHANGES' : ''}`,
    ...notes,
    '',
    'RUNS (style | seed | how it ended | actions | flags | file)',
    ...runs.slice(0, MOST_RUNS).map(({ style, replay, ending, findings, file }) =>
      `${style} | ${replay.seed} | ${ending} | ${replay.actions.length} | ${findings.length} | ${file}`),
  ];
  if (runs.length > MOST_RUNS) lines.push(`and ${runs.length - MOST_RUNS} more, in the same folder`);
  lines.push('', 'FLAGS (a reason to look, not always a fault)');
  for (const kind of Object.keys(KINDS) as Kind[]) lines.push(...reportKind(kind, runs));
  lines.push('', 'To read a whole run: npm run replay -- <file> --story');
  lines.push('To see everything at one moment: npm run replay -- <file> --at <action number or flag name>');
  return lines.join('\n');
}

function reportKind(kind: Kind, runs: readonly SavedRun[]): string[] {
  const found = runs.flatMap(({ findings, file }) => findings.filter((one) => one.kind === kind).map((one) => ({ ...one, file })));
  const worst = found.sort((a, b) => b.weight - a.weight).slice(0, MOST_FLAGS);
  const count = new Set(found.map(({ file }) => file)).size;
  const heading = `${kind}: ${found.length} in ${count} of ${runs.length} runs. Meaning: ${KINDS[kind]}.`;
  return [
    worst.length < found.length ? `${heading} The worst ${worst.length}:` : heading,
    ...worst.flatMap(({ name, at, from, comment, file }) => [
      `  ${name} at action ${at}: ${shorten(comment)}`,
      `    npm run replay -- ${file} --story --from ${Math.max(0, Math.min(from, at - LEAD_UP))} --to ${at}`,
    ]),
  ];
}

const shorten = (text: string): string => {
  const line = text.replaceAll('\n', ' ');
  return line.length > MOST_LETTERS ? `${line.slice(0, MOST_LETTERS)}...` : line;
};
