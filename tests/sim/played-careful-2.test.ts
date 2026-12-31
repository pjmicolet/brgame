import { it } from 'vitest';
import { carefulPolicy } from '../../scripts/player.ts';
import { checkPlayedRuns } from './played-runs.ts';

it('runs played with care never get stuck and never kill the healthy at a blow', { timeout: 120_000 }, () => {
  checkPlayedRuns(carefulPolicy, 26, 32);
});
