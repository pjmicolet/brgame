import { it } from 'vitest';
import { carefulPolicy } from '../../scripts/player.ts';
import { checkReplays } from './played-runs.ts';

it('more runs played with care replay exactly', { timeout: 120_000 }, () => {
  checkReplays(carefulPolicy);
});
