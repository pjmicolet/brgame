import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const folder = new URL('../../src/ui/', import.meta.url);

describe('the only way into the sim', () => {
  it('is the run, so that nothing the player does can go unrecorded', () => {
    const offenders = readdirSync(folder)
      .filter((file) => file.endsWith('.ts') && file !== 'run.ts')
      .filter((file) =>
        /\b(createGame|setUpGame|simulateGame|takeTurn|step)\s*\(/.test(readFileSync(new URL(file, folder), 'utf8')),
      );
    expect(offenders).toEqual([]);
  });
});
