import { it } from 'vitest';
import { randomPolicy } from '../../scripts/player.ts';
import { checkReplays } from './played-runs.ts';

it('more runs played at random replay exactly', { timeout: 120_000 }, () => {
  checkReplays(randomPolicy);
});
