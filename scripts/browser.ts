import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/** A muted browser without a window. Several can be open at once, each with its own port and profile. */

const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const START_MS = 15_000;
const SIZE = { width: 768, height: 672 };

type Fields = Record<string, unknown>;
type Answer = { id?: number; method?: string; params?: Fields; result?: Fields; error?: { message: string } };

export interface Page {
  goTo: (url: string) => Promise<void>;
  evaluate: (code: string) => Promise<unknown>;
  /** By `KeyboardEvent.code`, such as `KeyA`, `Digit1` or `Enter`. */
  press: (code: string) => Promise<void>;
  mouse: (type: 'mouseMoved' | 'mousePressed' | 'mouseReleased', x: number, y: number) => Promise<void>;
  /** As a PNG in base64. */
  picture: () => Promise<string>;
  /** Everything that went wrong in the page so far. */
  errors: readonly string[];
}

export async function withBrowser<T>(use: (page: Page) => Promise<T>): Promise<T> {
  const profile = mkdtempSync(join(tmpdir(), 'brgame-browser-'));
  const args = ['--headless=new', '--mute-audio', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run', 'about:blank'];
  const chrome = spawn(CHROME, args, { stdio: 'ignore' });
  const gone = new Promise<never>((_, reject) => {
    chrome.once('error', () => reject(new Error(`Could not start ${CHROME}. Set CHROME to the path of a browser.`)));
    chrome.once('exit', () => reject(new Error('The browser closed by itself')));
  });
  gone.catch(() => {});
  try {
    return await Promise.race([gone, openPage(profile).then(use)]);
  } finally {
    const closed = new Promise((done) => chrome.once('exit', done));
    if (chrome.kill()) await closed;
    rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
}

export const sleep = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms));

type Send = (method: string, params?: Fields) => Promise<Fields>;

async function connect(address: string): Promise<{ send: Send; errors: readonly string[] }> {
  const socket = new WebSocket(address);
  await new Promise((done) => socket.addEventListener('open', done, { once: true }));
  const waiting = new Map<number, (answer: Answer) => void>();
  const errors: string[] = [];
  socket.addEventListener('message', ({ data }) => {
    const answer = JSON.parse(String(data)) as Answer;
    if (answer.id !== undefined) waiting.get(answer.id)?.(answer);
    else errors.push(...errorIn(answer));
  });
  let latest = 0;
  const send: Send = async (method, params = {}) => {
    const id = ++latest;
    const answer = await new Promise<Answer>((done) => {
      waiting.set(id, done);
      socket.send(JSON.stringify({ id, method, params }));
    });
    waiting.delete(id);
    if (answer.error) throw new Error(`${method}: ${answer.error.message}`);
    return answer.result ?? {};
  };
  return { send, errors };
}

async function openPage(profile: string): Promise<Page> {
  const { send, errors } = await connect(await findPage(profile));
  await send('Page.enable');
  await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', { ...SIZE, deviceScaleFactor: 1, mobile: false });
  return {
    errors,
    goTo: async (url) => void (await send('Page.navigate', { url })),
    evaluate: async (expression) => {
      const { result } = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
      return (result as Fields).value;
    },
    press: async (code) => {
      const key = keyOf(code);
      await send('Input.dispatchKeyEvent', { type: 'keyDown', code, ...key });
      await sleep(60);
      await send('Input.dispatchKeyEvent', { type: 'keyUp', code, ...key });
    },
    mouse: async (type, x, y) =>
      void (await send('Input.dispatchMouseEvent', { type, x, y, button: type === 'mouseMoved' ? 'none' : 'left', clickCount: 1 })),
    picture: async () => (await send('Page.captureScreenshot')).data as string,
  };
}

/** The address of the tab, once the browser has written down its port. */
async function findPage(profile: string): Promise<string> {
  const until = Date.now() + START_MS;
  while (Date.now() < until) {
    await sleep(100);
    try {
      const [port] = readFileSync(join(profile, 'DevToolsActivePort'), 'utf8').split('\n');
      const targets = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()) as { type: string; webSocketDebuggerUrl: string }[];
      const page = targets.find(({ type }) => type === 'page');
      if (page) return page.webSocketDebuggerUrl;
    } catch {
      // Not there yet.
    }
  }
  throw new Error('The browser did not start in time');
}

function errorIn({ method, params = {} }: Answer): string[] {
  if (method === 'Runtime.exceptionThrown') {
    const { text, exception } = params.exceptionDetails as { text: string; exception?: { description?: string } };
    return [exception?.description ?? text];
  }
  if (method !== 'Runtime.consoleAPICalled' || params.type !== 'error') return [];
  return [(params.args as { value?: unknown; description?: string }[]).map(({ value, description }) => description ?? JSON.stringify(value)).join(' ')];
}

const NAMED: Record<string, { key: string; windowsVirtualKeyCode: number }> = {
  Enter: { key: 'Enter', windowsVirtualKeyCode: 13 },
  Tab: { key: 'Tab', windowsVirtualKeyCode: 9 },
  Escape: { key: 'Escape', windowsVirtualKeyCode: 27 },
  Backspace: { key: 'Backspace', windowsVirtualKeyCode: 8 },
  Space: { key: ' ', windowsVirtualKeyCode: 32 },
  ArrowLeft: { key: 'ArrowLeft', windowsVirtualKeyCode: 37 },
  ArrowUp: { key: 'ArrowUp', windowsVirtualKeyCode: 38 },
  ArrowRight: { key: 'ArrowRight', windowsVirtualKeyCode: 39 },
  ArrowDown: { key: 'ArrowDown', windowsVirtualKeyCode: 40 },
  F2: { key: 'F2', windowsVirtualKeyCode: 113 },
};

function keyOf(code: string): { key: string; windowsVirtualKeyCode: number } {
  const named = NAMED[code];
  if (named) return named;
  const [, letter] = /^(?:Key|Digit)([A-Z0-9])$/.exec(code) ?? [];
  if (!letter) throw new Error(`No key "${code}". There are: A to Z, 0 to 9, ${Object.keys(NAMED).join(', ')}`);
  return { key: letter.toLowerCase(), windowsVirtualKeyCode: letter.charCodeAt(0) };
}

export const savePicture = (path: string, picture: string): void => writeFileSync(path, Buffer.from(picture, 'base64'));
