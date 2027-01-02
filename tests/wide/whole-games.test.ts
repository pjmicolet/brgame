import { vi } from 'vitest';
import { seedsBelow } from '../sim/games.ts';
import { checkWholeGames } from '../sim/whole-games/all.ts';

vi.mock('../../src/sim/groups.ts', async (load) => (await import('../sim/whole-games/minds.ts')).rememberMinds(await load()));

// `npm test` has the first ten.
checkWholeGames(seedsBelow(40).slice(10));
