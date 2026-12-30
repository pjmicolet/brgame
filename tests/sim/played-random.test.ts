import { it } from 'vitest';
import { randomPolicy } from '../../scripts/player.ts';
import { checkPlayedRuns } from './played-runs.ts';

it('runs played at random never get stuck, never kill the healthy at a blow, and replay exactly', { timeout: 120_000 }, () => {
  checkPlayedRuns(randomPolicy, 20, 32);
});
