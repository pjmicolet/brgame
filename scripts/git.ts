import { execFileSync } from 'node:child_process';
import type { Build } from '../src/sim/index.ts';

/** What git says, or null if it fails. */
export function git(...args: string[]): string | null {
  try {
    const options = { cwd: import.meta.dirname, encoding: 'utf8', stdio: 'pipe' } as const;
    // Others may be using git at the same time, so do not take its lock.
    return execFileSync('git', ['--no-optional-locks', ...args], options).trim();
  } catch {
    return null;
  }
}

/** Untracked files don't count: one that the game uses shows as a change in a file that imports it. */
export const currentBuild = (): Build => ({
  commit: git('rev-parse', 'HEAD') ?? 'unknown',
  isDirty: git('status', '--porcelain', '--untracked-files=no') !== '',
});
