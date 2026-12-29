import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { BaseSequencer, type TestSpecification } from 'vitest/node';

const ROOT = join(import.meta.dirname, '..');

/**
 * Longest first. Vitest cannot tell by itself: its durations leave out what a file does while loading,
 * and without a cache it goes by the size of the file.
 */
const SLOW_FILES = [
  'tests/sim/played-random-replays.test.ts',
  'tests/sim/hospital.test.ts',
  'tests/sim/scenarios-1.test.ts',
  'tests/sim/fight.test.ts',
  'tests/sim/played-careful-replays.test.ts',
  'tests/sim/scenarios-2.test.ts',
  'tests/sim/played-careful-1.test.ts',
  'tests/sim/scenarios-3.test.ts',
  'tests/sim/played-careful-2.test.ts',
  'tests/sim/npc-runs-1.test.ts',
  'tests/sim/npc-runs-2.test.ts',
  'tests/sim/played-random.test.ts',
  'tests/sim/island.test.ts',
  'tests/ui/groupFight.test.ts',
  'tests/ui/peaceOffer.test.ts',
  'tests/ui/encounter.test.ts',
  'tests/sim/cast.test.ts',
].map((file) => join(ROOT, file));

/** Starts the slow files first, so that none of them is left to run alone at the end. */
export class SlowFirstSequencer extends BaseSequencer {
  override async sort(files: TestSpecification[]): Promise<TestSpecification[]> {
    const missing = SLOW_FILES.filter((file) => !existsSync(file));
    if (missing.length > 0) throw new Error(`SLOW_FILES in vite/slowFirst.ts names files that do not exist: ${missing.join(', ')}`);

    const sorted = await super.sort(files);
    const slow = SLOW_FILES.flatMap((file) => sorted.filter(({ moduleId }) => moduleId === file));
    return [...slow, ...sorted.filter((spec) => !slow.includes(spec))];
  }
}
