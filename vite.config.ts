import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Phaser alone is over the default 500 kB warning limit.
  build: { chunkSizeWarningLimit: 2000 },
  test: { include: ['tests/**/*.test.ts'] },
});
