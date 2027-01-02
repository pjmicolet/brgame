import { defineConfig } from 'vitest/config';
import { buildPlugin } from './vite/build.ts';
import { replayPlugin } from './vite/replays.ts';
import { SlowFirstSequencer } from './vite/slowFirst.ts';

export default defineConfig(({ mode }) => ({
  plugins: [buildPlugin(), replayPlugin()],
  // Phaser alone is over the default 500 kB warning limit.
  build: { chunkSizeWarningLimit: 2000 },
  // `npm run workshop`: a port of its own, and a cache that the dev server and other worktrees don't share.
  ...(mode === 'workshop' && { cacheDir: '.scratch/workshop-vite', server: { port: 5190, open: '/workshop.html' } }),
  // `tests/wide` has the checks of `tests/sim` on many more seeds: `npm run test:wide`.
  test:
    mode === 'wide'
      ? { include: ['tests/wide/*.test.ts'], testTimeout: 600_000 }
      : // Some tests play whole runs, which takes a while on a busy machine.
        { include: ['tests/**/*.test.ts'], exclude: ['tests/wide/**'], testTimeout: 30_000, sequence: { sequencer: SlowFirstSequencer } },
}));
