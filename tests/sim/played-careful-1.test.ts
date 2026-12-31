import { it } from 'vitest';
import { carefulPolicy } from '../../scripts/player.ts';
import { checkPlayedRuns } from './played-runs.ts';

it('runs played with care never get stuck, never kill the healthy at a blow, and replay exactly', { timeout: 120_000 }, () => {
  checkPlayedRuns(carefulPolicy, 16, 24);
});
