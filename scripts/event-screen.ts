import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { createServer } from 'vite';
import type { Replay } from '../src/sim/index.ts';
import { newRunUi } from '../src/ui/runUi.ts';
import { SCREEN } from '../src/ui/screen.ts';
import { buildPlugin } from '../vite/build.ts';
import { savePicture, sleep, withBrowser, type Page } from './browser.ts';
import { plugIntoPage } from './event-plug.ts';

const ROOT = join(import.meta.dirname, '..');
const OUT = join(ROOT, '.scratch', 'event');
/** Some screens never stop moving. */
const SETTLE_MS = 2500;
const LOAD_MS = 60_000;

/** Show an event in the browser right after its last action, and take the steps. False if the page had errors. */
export async function showEvent(replay: Replay, file: string | null, steps: string, name: string): Promise<boolean> {
  mkdirSync(OUT, { recursive: true });
  const server = await createServer({
    root: ROOT,
    configFile: false,
    logLevel: 'error',
    // Not shared with the dev server or with another worktree, and blind to files that others edit meanwhile.
    cacheDir: join(ROOT, '.scratch', 'event-vite'),
    server: { host: '127.0.0.1', port: 0, hmr: false, watch: null },
    plugins: [buildPlugin(), ...(file === null ? [] : [plugIntoPage(file)])],
  });
  try {
    await server.listen();
    const [address] = server.resolvedUrls?.local ?? [];
    if (!address) throw new Error('The game could not be served');
    return await withBrowser(async (page) => {
      await openEvent(page, address, replay);
      await takeSteps(page, ['shot:start', ...steps.split(/\s+/).filter(Boolean)], name);
      for (const error of page.errors) console.log(`PAGE ERROR ${error}`);
      return page.errors.length === 0;
    });
  } finally {
    await server.close();
  }
}

async function openEvent(page: Page, address: string, replay: Replay): Promise<void> {
  const { seed, options, actions } = replay;
  const { scenario, scene, contestants } = options;
  const query = new URLSearchParams({ seed: String(seed), ...(scenario && { scenario }), ...(contestants && { contestants: String(contestants) }) });
  const url = `${address}?${query.toString()}`;
  // The address has no room for a scene, so that always comes from a recording.
  const isRecorded = actions.length > 0 || scene !== undefined;
  const id = randomUUID();
  const recording = JSON.stringify({ ...replay, flags: [], ui: newRunUi(id, Date.now()) });
  const key = JSON.stringify(`brgame.replay.${id}`);
  if (isRecorded) {
    // Any page of the same address will do to leave the recording in, and this one does not start the game.
    await page.goTo(`${address}package.json`);
    await waitFor(page, `location.pathname === '/package.json' && document.readyState === 'complete'`);
    await page.evaluate(`localStorage.setItem(${key}, ${JSON.stringify(recording)});
      sessionStorage.setItem('brgame.after-crash', ${JSON.stringify(`go-on ${id}`)})`);
  }
  await page.goTo(url);
  await waitFor(page, `location.search !== '' && document.querySelector('canvas') !== null`);
  await sleep(500);
  if (!isRecorded || actions.length > 0) return;
  // A recording without actions opens with the story of how a run begins. It is saved again once it is there.
  await waitFor(page, `localStorage.getItem(${key}) !== ${JSON.stringify(recording)}`);
  await page.press('Escape');
}

async function waitFor(page: Page, condition: string): Promise<void> {
  const until = Date.now() + LOAD_MS;
  while (!(await page.evaluate(condition).catch(() => false))) {
    if (Date.now() > until) throw new Error(`The page did not load: ${[...page.errors, condition].join(' ')}`);
    await sleep(100);
  }
}

async function takeSteps(page: Page, steps: readonly string[], name: string): Promise<void> {
  const all = steps.at(-1)?.startsWith('shot:') ? steps : [...steps, 'shot:end'];
  for (const step of all) {
    const [what = '', detail = ''] = step.split(':');
    if (what === 'shot') await shoot(page, join(OUT, `${name}-${detail}.png`));
    else if (what === 'snap') savePicture(join(OUT, `${name}-${detail}.png`), await page.picture());
    else if (what === 'wait') await sleep(Number(detail));
    else if (what === 'click' || what === 'move') await point(page, detail, what === 'click');
    else await page.press(codeOf(what === 'tap' ? detail : step));
    // A `tap` is not waited after, so that a `snap` catches what it starts.
    if (what !== 'shot' && what !== 'snap' && what !== 'tap') await sleep(150);
  }
}

/** Wait until the picture stays the same, then keep it. */
async function shoot(page: Page, path: string): Promise<void> {
  const until = Date.now() + SETTLE_MS;
  let picture = await page.picture();
  while (Date.now() < until) {
    await sleep(250);
    const next = await page.picture();
    const isStill = next === picture;
    picture = next;
    if (isStill) break;
  }
  savePicture(path, picture);
  console.log(relative(process.cwd(), path));
}

/** `at` is in pixels of the game, as in the code that draws it. */
async function point(page: Page, at: string, isClick: boolean): Promise<void> {
  const [x = NaN, y = NaN] = at.split(',').map(Number);
  if (Number.isNaN(x + y)) throw new Error(`Not a place on the screen: ${at}`);
  const box = (await page.evaluate(`(({ x, y, width, height }) => ({ x, y, width, height }))(document.querySelector('canvas').getBoundingClientRect())`)) as Record<'x' | 'y' | 'width' | 'height', number>;
  const place = [box.x + ((x + 0.5) * box.width) / SCREEN.width, box.y + ((y + 0.5) * box.height) / SCREEN.height] as const;
  await page.mouse('mouseMoved', ...place);
  if (!isClick) return;
  await sleep(150);
  await page.mouse('mousePressed', ...place);
  await page.mouse('mouseReleased', ...place);
}

/** `1` and `m` are short for `Digit1` and `KeyM`. */
function codeOf(key: string): string {
  if (/^\d$/.test(key)) return `Digit${key}`;
  return /^[a-z]$/i.test(key) ? `Key${key.toUpperCase()}` : key;
}
