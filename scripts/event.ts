/** Start right at an event, and check it with or without the screen. See USAGE and `doc/events.md`. */
import { existsSync } from 'node:fs';
import { basename, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import type { ScenarioId } from '../src/sim/index.ts';
import { readActions } from './event-actions.ts';
import { PLUGGED_ID, plugIntoNode } from './event-plug.ts';
import type { EventRun } from './event-run.ts';
import { currentBuild } from './git.ts';

const USAGE = `Usage: npm run event -- <scenario or file.ts> [options]
       npm run event -- --list
  --do "<actions>"      such as "rest*2 move:north attack say:ask-now"
  --expect "<events>"   types of events that have to happen, such as "attacked fled"
  --seed <n>            the first seed. 1 if left out
  --seeds <n>           try so many seeds, with one line for each
  --contestants <n>     12 if left out
  --person <who>        a name or id, or "all": print who they are and why after the actions, instead of the situation
  --screen "<steps>"    open it in a muted browser after the actions: keys, click:x,y move:x,y wait:ms shot:name
A seed whose island has no room for the event is skipped. Exits with 1 if anything is not as it should be.`;

/** What a file with an event can export besides the scenario itself. */
interface Plug {
  /** As for --do, which goes before it. */
  actions?: string;
  /** Throws if the event did not go as it should. */
  check?: (run: EventRun) => void;
}

function readArgs() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      list: { type: 'boolean', default: false },
      do: { type: 'string' },
      expect: { type: 'string', default: '' },
      seed: { type: 'string', default: '1' },
      seeds: { type: 'string', default: '1' },
      contestants: { type: 'string', default: '12' },
      person: { type: 'string' },
      screen: { type: 'string' },
    },
  });
  const [name, ...rest] = positionals;
  if ((name === undefined) !== values.list || rest.length > 0) throw new Error(USAGE);
  const [seed, seeds, contestants] = [values.seed, values.seeds, values.contestants].map(readCount) as [number, number, number];
  if (values.person !== undefined && seeds > 1) throw new Error('--person is for a single seed: leave out --seeds');
  return { ...values, name: name ?? '', seed, seeds, contestants };
}

function readCount(text: string): number {
  if (!/^\d+$/.test(text)) throw new Error(`Not a number: ${text}\n${USAGE}`);
  return Number(text);
}

async function main(): Promise<void> {
  const args = readArgs();
  const file = args.name.endsWith('.ts') ? resolve(args.name) : null;
  if (file !== null) {
    if (!existsSync(file)) throw new Error(`There is no file ${file}`);
    plugIntoNode(file);
  }
  // Only now, as the event has to be plugged in first.
  const { isScenario, SCENARIOS } = await import('../src/sim/index.ts');
  if (args.list) {
    console.log(SCENARIOS.map(({ id, label }) => `${id}: ${label}`).join('\n'));
    return;
  }
  const scenario = file === null ? args.name : PLUGGED_ID;
  if (!isScenario(scenario)) throw new Error(`No scenario "${args.name}". See --list, or write one in a file: doc/events.md`);
  const plug: Plug = file === null ? {} : await import(pathToFileURL(file).href);
  const last = await playSeeds(args, scenario, plug);
  if (args.screen === undefined || !last) return;
  const { showEvent } = await import('./event-screen.ts');
  const isClean = await showEvent(last.replay, file, args.screen, file === null ? args.name : basename(file, '.ts'));
  if (!isClean) process.exitCode = 1;
}

/** Returns the first run that went as it should. */
async function playSeeds(args: ReturnType<typeof readArgs>, scenario: ScenarioId, { actions, check }: Plug): Promise<EventRun | null> {
  const { expectEvents, playEvent, setUp, tellEvent } = await import('./event-run.ts');
  const { describePeople } = await import('./describe-person.ts');
  const { seed, seeds, contestants, person } = args;
  const todo = readActions(args.do ?? actions ?? '');
  const build = currentBuild();
  let good: EventRun | null = null;
  let failed = 0;
  let skipped = 0;
  const expected = args.expect.split(/[\s,]+/).filter(Boolean);
  for (let i = seed; i < seed + seeds; i++) {
    let ready;
    try {
      ready = setUp(build, i, { scenario, contestants });
    } catch (error) {
      skipped++;
      console.log(`Seed ${i}: skipped, the event cannot be set up here. ${wordsOf(error)}`);
      continue;
    }
    try {
      const run = playEvent(ready, todo);
      if (person !== undefined) console.log(describePeople(run.state, person).join('\n'));
      else if (seeds === 1) console.log(tellEvent(run));
      expectEvents(run, expected);
      check?.(run);
      good ??= run;
      console.log(`Seed ${i}: ok`);
    } catch (error) {
      failed++;
      console.log(`Seed ${i}: FAILED. ${wordsOf(error)}`);
    }
  }
  if (seeds > 1) console.log(`${seeds - failed - skipped} ok, ${failed} failed, ${skipped} skipped`);
  if (failed > 0 || !good) process.exitCode = 1;
  return good;
}

const wordsOf = (error: unknown): string => (error instanceof Error ? error.message : String(error));

try {
  await main();
} catch (error) {
  console.error(wordsOf(error));
  process.exitCode = 1;
}
