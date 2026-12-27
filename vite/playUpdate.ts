import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { COMMIT_VARIABLE, whoHasPort } from './playPort.ts';

/**
 * Put a commit in `play/`, but only if it passes every check: `npm run play:update -- [commit]`.
 * It works on an export of the commit, so changes that are not committed play no part.
 */

const ROOT = realpathSync(join(import.meta.dirname, '..'));
const PLAY = join(ROOT, 'play');
/** Lines of a failed check to show. */
const LINES_SHOWN = 40;

class Problem extends Error {}

const running = new Set<ChildProcess>();
let work: string | null = null;

function cleanUp(): void {
  for (const child of running) child.kill();
  if (work) rmSync(work, { recursive: true, force: true });
}

const git = (...args: string[]): string =>
  execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', stdio: 'pipe' }).trim();

function findCommit(name: string): string {
  try {
    return git('rev-parse', '--verify', '--quiet', '--end-of-options', `${name}^{commit}`);
  } catch {
    throw new Problem(`There is no commit "${name}".`);
  }
}

async function refuseIfPlaying(): Promise<void> {
  if ((await whoHasPort(PLAY)) === 'this') {
    throw new Problem('The game is being played: npm run play is still running. Stop that first, then try again.');
  }
}

/** Run a program in the export, and fail with the end of its output if it does. */
function run(what: string, folder: string, program: string, args: string[], env = {}): Promise<void> {
  return new Promise((resolve, reject) => {
    const start = Date.now();
    const child = spawn(program, args, { cwd: folder, env: { ...process.env, ...env } });
    running.add(child);
    let output = '';
    const listen = (chunk: Buffer) => (output += chunk.toString('utf8'));
    child.stdout.on('data', listen);
    child.stderr.on('data', listen);
    child.on('error', reject);
    child.on('close', (code) => {
      running.delete(child);
      if (code === 0) {
        console.log(`  ${what}: passed in ${Math.round((Date.now() - start) / 1000)} s`);
        resolve();
      } else {
        const end = output.trimEnd().split('\n').slice(-LINES_SHOWN).join('\n');
        reject(new Problem(`${end}\n\n${what}: FAILED.`));
      }
    });
  });
}

async function installPackages(folder: string): Promise<void> {
  const lockOf = (path: string) => readFileSync(join(path, 'package-lock.json'), 'utf8');
  if (lockOf(folder) === lockOf(ROOT)) {
    symlinkSync(join(ROOT, 'node_modules'), join(folder, 'node_modules'));
    return;
  }
  console.log('This commit uses other packages, so those are installed for it first.');
  await run('packages', folder, 'npm', ['ci', '--ignore-scripts', '--prefer-offline']);
}

/** Put the new build in place, or leave everything as it was if that fails. */
function swap(built: string): void {
  mkdirSync(PLAY, { recursive: true });
  // Copied into the folder first, so that all that remains is renaming.
  const fresh = mkdtempSync(join(PLAY, '.new-'));
  const old = mkdtempSync(join(PLAY, '.old-'));
  const before = readdirSync(PLAY).filter((name) => !name.startsWith('.new-') && !name.startsWith('.old-'));
  const moved: [from: string, to: string][] = [];
  const move = (from: string, to: string) => {
    renameSync(from, to);
    moved.push([from, to]);
  };
  try {
    cpSync(built, fresh, { recursive: true });
    for (const name of before) move(join(PLAY, name), join(old, name));
    for (const name of readdirSync(fresh)) move(join(fresh, name), join(PLAY, name));
  } catch (error) {
    for (const [from, to] of moved.reverse()) renameSync(to, from);
    rmSync(fresh, { recursive: true, force: true });
    rmSync(old, { recursive: true, force: true });
    throw error;
  }
  rmSync(fresh, { recursive: true, force: true });
  rmSync(old, { recursive: true, force: true });
}

async function update(name: string): Promise<void> {
  const commit = findCommit(name);
  await refuseIfPlaying();
  const label = git('log', '-1', '--format=%h %s', commit);
  console.log(`Checking ${label}`);

  work = realpathSync(mkdtempSync(join(tmpdir(), 'brgame-play-')));
  const folder = join(work, 'export');
  const built = join(work, 'built');
  mkdirSync(folder);
  const archive = join(work, 'export.tar');
  git('archive', '--format=tar', `--output=${archive}`, commit);
  execFileSync('tar', ['-xf', archive, '-C', folder]);
  if (!existsSync(join(folder, 'vite', 'playMain.ts'))) {
    throw new Problem('That commit is from before npm run play, so it has no server to go with it.');
  }
  await installPackages(folder);

  const vite = (...args: string[]) => [join('node_modules', 'vite', 'bin', 'vite.js'), 'build', ...args];
  const env = { [COMMIT_VARIABLE]: commit };
  const build = async () => {
    // Not minified, so that a recorded crash says where it happened.
    await run('game', folder, process.execPath, vite('--minify', 'false', '--outDir', join(built, 'game')), env);
    // After the other, because Vite allows only one build of a project at a time.
    await run('server', folder, process.execPath, vite('--ssr', 'vite/playMain.ts', '--outDir', join(work as string, 'server')));
  };
  await Promise.all([
    run('typecheck', folder, 'npm', ['run', 'typecheck']),
    run('tests', folder, 'npm', ['test']),
    build(),
  ]);
  cpSync(join(work, 'server', 'playMain.js'), join(built, 'server.js'));
  // The folder above says so too, but the build should not depend on that.
  writeFileSync(join(built, 'package.json'), '{ "type": "module" }\n');
  writeFileSync(join(built, 'build.json'), `${JSON.stringify({ commit, label }, null, 2)}\n`);

  // Someone may have started to play in the meantime.
  await refuseIfPlaying();
  swap(built);
  console.log(`play/ now has ${label}. Start it with: npm run play`);
}

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    cleanUp();
    process.exit(1);
  });
}

const [name = 'HEAD', ...rest] = process.argv.slice(2);
try {
  if (rest.length > 0) throw new Problem('Usage: npm run play:update -- [commit]');
  await update(name);
} catch (error) {
  console.error(error instanceof Problem ? error.message : error);
  console.error('play/ is unchanged.');
  process.exitCode = 1;
} finally {
  cleanUp();
}
