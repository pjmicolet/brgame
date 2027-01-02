import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { BaseSequencer, type TestSpecification } from 'vitest/node';

const ROOT = join(import.meta.dirname, '..');

/**
 * Longest first. Vitest cannot tell by itself: its durations leave out what a file does while loading,
 * and without a cache it goes by the size of the file.
 */
const SLOW_FILES = [
  'tests/sim/scenarios-1.test.ts',
  'tests/sim/scenarios-2.test.ts',
  'tests/sim/scenarios-3.test.ts',
  'tests/sim/replay.test.ts',
  'tests/sim/harbour-alarm.test.ts',
  'tests/ui/scenarios.test.ts',
  'tests/sim/whole-games.test.ts',
  'tests/sim/played-careful-1.test.ts',
  'tests/sim/hospital.test.ts',
  'tests/sim/every-seed.test.ts',
  'tests/sim/company.test.ts',
  'tests/sim/chase.test.ts',
  'tests/sim/played-careful-2.test.ts',
  'tests/sim/revenge-words.test.ts',
  'tests/sim/played-random-replays.test.ts',
  'tests/sim/walking.test.ts',
  'tests/sim/played-careful-replays.test.ts',
  'tests/sim/conversation.test.ts',
  'tests/sim/harbour.test.ts',
  'tests/sim/played-random.test.ts',
  'tests/ui/groupFight.test.ts',
  'tests/ui/peaceOffer.test.ts',
  'tests/ui/encounter.test.ts',
].map((file) => join(ROOT, file));

/** Starts the slow files first, so that none of them is left to run alone at the end, and deals them evenly over the machines of `--shard`. */
export class SlowFirstSequencer extends BaseSequencer {
  override async shard(files: TestSpecification[]): Promise<TestSpecification[]> {
    const { index, count } = this.ctx.config.shard ?? { index: 1, count: 1 };
    const rest = files.filter(({ moduleId }) => !SLOW_FILES.includes(moduleId));
    rest.sort((a, b) => a.moduleId.localeCompare(b.moduleId, 'en'));
    const slow = SLOW_FILES.flatMap((file) => files.filter(({ moduleId }) => moduleId === file));
    return [...slow, ...rest].filter((_, i) => machineOf(i, count) === index);
  }

  override async sort(files: TestSpecification[]): Promise<TestSpecification[]> {
    const missing = SLOW_FILES.filter((file) => !existsSync(file));
    if (missing.length > 0) throw new Error(`SLOW_FILES in vite/slowFirst.ts names files that do not exist: ${missing.join(', ')}`);

    const sorted = await super.sort(files);
    const slow = SLOW_FILES.flatMap((file) => sorted.filter(({ moduleId }) => moduleId === file));
    return [...slow, ...sorted.filter((spec) => !slow.includes(spec))];
  }
}

/** From 1. Back and forth, as in 1 2 3 3 2 1, so that the first machine doesn't get the slowest file of every round. */
function machineOf(position: number, count: number): number {
  const place = position % (2 * count);
  return place < count ? place + 1 : 2 * count - place;
}
