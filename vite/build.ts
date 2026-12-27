import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type { Plugin } from 'vite';
import type { Build } from '../src/sim/index.ts';
import { BUILD_META, BUILD_PATH, readBuild, writeBuild } from '../src/ui/buildText.ts';
import { COMMIT_VARIABLE } from './playPort.ts';

/** What the game is made from. Changes elsewhere, such as in the documents, do not affect it. */
const SOURCES = ['src', 'vite', 'index.html', 'package-lock.json', 'vite.config.ts'];

export async function findBuild(root: string): Promise<Build> {
  // Others may be using git at the same time, so do not take its lock.
  const git = async (...args: string[]) =>
    (await promisify(execFile)('git', ['--no-optional-locks', ...args], { cwd: root })).stdout.trim();
  try {
    const [commit, changes] = await Promise.all([
      git('rev-parse', 'HEAD'),
      git('status', '--porcelain', '--', ...SOURCES),
    ]);
    return { commit, isDirty: changes !== '' };
  } catch {
    return { commit: 'unknown', isDirty: true };
  }
}

/**
 * Write the version of the game into the page. The dev server does this each time the page is
 * loaded, so it stays right when the code changes while the server runs.
 */
export function buildPlugin(): Plugin {
  let root = '.';
  let given: Build | null = null;
  return {
    name: 'brgame-build',
    configResolved(config) {
      root = config.root;
      const commit = process.env[COMMIT_VARIABLE];
      if (commit && config.command === 'build') given = readBuild(`${commit} clean`);
    },
    async transformIndexHtml() {
      const content = writeBuild(given ?? (await findBuild(root)));
      return [{ tag: 'meta', attrs: { name: BUILD_META, content }, injectTo: 'head' }];
    },
    configureServer(server) {
      server.middlewares.use(BUILD_PATH, (_, response) => {
        void findBuild(root).then((build) => {
          response.setHeader('content-type', 'text/plain');
          response.setHeader('cache-control', 'no-store');
          response.end(writeBuild(build));
        });
      });
    },
  };
}
