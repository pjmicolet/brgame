import { defineConfig } from 'vitest/config';
import { buildPlugin } from './vite/build.ts';
import { replayPlugin } from './vite/replays.ts';

export default defineConfig({
  plugins: [buildPlugin(), replayPlugin()],
  // Phaser alone is over the default 500 kB warning limit.
  build: { chunkSizeWarningLimit: 2000 },
  // Some tests play whole runs, which takes a while on a busy machine.
  test: { include: ['tests/**/*.test.ts'], testTimeout: 30_000 },
});
