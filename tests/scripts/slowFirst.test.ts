import { globSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { TestSpecification, Vitest } from 'vitest/node';
import { SlowFirstSequencer } from '../../vite/slowFirst.ts';

const ROOT = join(import.meta.dirname, '../..');
const files = globSync('tests/**/*.test.ts', { cwd: ROOT }).map((file) => ({ moduleId: join(ROOT, file) }) as TestSpecification);

const filesOf = async (index: number, count: number) => {
  const sequencer = new SlowFirstSequencer({ config: { shard: { index, count } } } as Vitest);
  return (await sequencer.shard(files)).map(({ moduleId }) => moduleId);
};

describe('the tests spread over several machines', () => {
  it.each([1, 2, 3, 4])('run each file on exactly one of %i', async (count) => {
    const all = await Promise.all(Array.from({ length: count }, (_, i) => filesOf(i + 1, count)));
    expect(all.flat().sort()).toEqual(files.map(({ moduleId }) => moduleId).sort());
  });

  it('start the three slowest files on a machine each', async () => {
    const firsts = await Promise.all([1, 2, 3].map(async (index) => (await filesOf(index, 3))[0]));
    expect(firsts.map((file) => file?.replace(/^.*\//, ''))).toEqual(['scenarios-1.test.ts', 'scenarios-2.test.ts', 'scenarios-3.test.ts']);
  });
});
