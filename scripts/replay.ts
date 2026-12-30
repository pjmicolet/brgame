/** Play a recorded run up to a moment, or tell what happened in it. See USAGE. */
import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { parseReplay, playReplay, type GameState, type Playback, type PlayedStep, type Replay } from '../src/sim/index.ts';
import { explain, findPerson } from './explain.ts';
import { explainText } from './explain-text.ts';
import { currentBuild } from './git.ts';
import { compareBuild, describe, describeDivergence, findMoment, printable, toText } from './replay-report.ts';
import { tellStory } from './story.ts';

const USAGE = `Usage: npm run replay -- <file> [--at <moment>] [--json]
       npm run replay -- <file> [--at <moment>] --explain <name or id>
       npm run replay -- <file> --story [--from <moment>] [--to <moment>]
A moment is an action number or the name of a flag.`;

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

function readArgs() {
  try {
    const { values, positionals } = parseArgs({
      allowPositionals: true,
      options: {
        at: { type: 'string' },
        explain: { type: 'string' },
        json: { type: 'boolean', default: false },
        story: { type: 'boolean', default: false },
        from: { type: 'string' },
        to: { type: 'string' },
      },
    });
    const [file, ...rest] = positionals;
    const { at, explain, json, story, from, to } = values;
    const isMoment = at !== undefined || explain !== undefined || json;
    const isStretch = from !== undefined || to !== undefined;
    const isMixed = (story ? isMoment : isStretch) || (json && explain !== undefined);
    if (file !== undefined && rest.length === 0 && !isMixed) return { file, ...values };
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

function readReplay(path: string): Replay {
  const parsed = parseReplay(readFile(path));
  return parsed.ok ? parsed.replay : fail(parsed.error);
}

function momentIn(replay: Replay, asked: string | undefined): number {
  const moment = findMoment(replay, asked);
  if (moment !== null) return moment;
  const names = replay.flags.map(({ name }) => JSON.stringify(name)).join(', ') || 'none';
  return fail(`No moment ${JSON.stringify(asked)}. Actions: 0 to ${replay.actions.length}. Flags: ${names}`);
}

function printMoment(replay: Replay, moment: number, warnings: string[], isJson: boolean): Playback {
  const playback = playReplay(replay, moment);
  const summary = describe(replay, moment, playback, warnings);
  console.log(isJson ? JSON.stringify(summary, null, 2) : toText(summary));
  return playback;
}

function printPerson(replay: Replay, moment: number, warnings: string[], asked: string): Playback {
  const playback = playReplay(replay, moment);
  const { state, at, divergence } = playback;
  const lines = [
    `Seed ${replay.seed}, commit ${replay.build.commit}, action ${at} of ${replay.actions.length}`,
    ...warnings.map((warning) => `WARNING: ${warning}`),
    ...(divergence ? [describeDivergence(divergence)] : []),
    ...explainPerson(state, asked),
  ];
  console.log(lines.map(printable).join('\n'));
  return playback;
}

function explainPerson(state: GameState, asked: string): string[] {
  const found = findPerson(state, asked);
  return found.ok ? explainText(state, explain(state, found.person)) : fail(printable(found.error));
}

function printStory(replay: Replay, from: number, to: number, warnings: string[]): Playback {
  if (from > to) fail(`Action ${from} comes after action ${to}.`);
  const steps: PlayedStep[] = [];
  const playback = playReplay(replay, to, (played) => steps.push(played));
  const lines = [
    `Seed ${replay.seed}, commit ${replay.build.commit}, actions ${from} to ${playback.at} of ${replay.actions.length}`,
    ...warnings.map((warning) => `WARNING: ${warning}`),
    ...tellStory(replay, steps, from),
    ...(playback.divergence ? [describeDivergence(playback.divergence)] : []),
  ];
  console.log(lines.map(printable).join('\n'));
  return playback;
}

const { file, at, explain: person, json, story, from, to } = readArgs();
const replay = readReplay(file);
const warnings = compareBuild(replay.build, currentBuild());

function print(): Playback {
  if (story) return printStory(replay, momentIn(replay, from ?? '0'), momentIn(replay, to), warnings);
  const moment = momentIn(replay, at);
  return person === undefined ? printMoment(replay, moment, warnings, json) : printPerson(replay, moment, warnings, person);
}

const { divergence } = print();
if (divergence) process.exitCode = 2;
