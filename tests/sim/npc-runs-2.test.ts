import { describe, it } from 'vitest';
import { checkWholeRuns } from './whole-runs.ts';

describe('playing the NPCs', () => {
  it('only ever takes legal actions over whole runs', { timeout: 60_000 }, () => {
    checkWholeRuns(105, 110);
  });
});
