import { vi } from 'vitest';
import { seedsBelow } from './games.ts';
import { checkWholeGames } from './whole-games/all.ts';

vi.mock('../../src/sim/groups.ts', async (load) => (await import('./whole-games/minds.ts')).rememberMinds(await load()));

checkWholeGames(seedsBelow(10));
