import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { createServer, request, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createGame, parseReplay, startReplay } from '../../src/sim/index.ts';
import { REPLAYS_PATH, replayName } from '../../src/ui/replayFile.ts';
import { newRunUi } from '../../src/ui/runUi.ts';
import { MAX_BYTES, replayHandler, replayPlugin } from '../../vite/replays.ts';

const STARTED = new Date(2026, 11, 27, 9, 5, 7).getTime();
const BUILD = { commit: 'unknown', isDirty: true };
const GAME = startReplay(BUILD, 3, { contestants: 1 }, createGame(3, { contestants: 1 }));

const recording = (ui: object = {}) =>
  JSON.stringify({ ...GAME, ui: { ...newRunUi('00000001-0000', STARTED), ...ui } });

let root: string;
let folder: string;
let server: Server;
let port: number;

beforeEach(async () => {
  root = mkdtempSync(join(tmpdir(), 'brgame-'));
  folder = join(root, 'replays');
  server = createServer(replayHandler(folder, parseReplay));
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  port = (server.address() as AddressInfo).port;
});
afterEach(async () => {
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
  rmSync(root, { recursive: true });
});

interface Sent {
  body?: string;
  method?: string;
  path?: string;
  headers?: Record<string, string>;
}

/** Send what the game would send, apart from the changes given. */
function send({ body = recording(), method = 'POST', path = '/', headers = {} }: Sent = {}) {
  const host = `localhost:${port}`;
  const all = { host, origin: `http://${host}`, 'content-type': 'application/json', ...headers };
  return new Promise<{ status: number; text: string }>((resolve, reject) => {
    const sending = request({ host: '127.0.0.1', port, method, path, headers: all }, (response) => {
      let text = '';
      response.on('data', (chunk) => (text += chunk));
      response.on('end', () => resolve({ status: response.statusCode ?? 0, text }));
    });
    sending.on('error', reject);
    sending.end(body);
  });
}

const files = (path = folder) => {
  try {
    return readdirSync(path).sort();
  } catch {
    return [];
  }
};

const NAME = '2026-12-27_09-05-07_seed-3';

describe('writing recordings', () => {
  it('names the file after the start and the seed, and keeps to one file for each run', async () => {
    expect(replayName(STARTED, 3)).toBe(NAME);
    expect(await send()).toEqual({ status: 200, text: `${NAME}.json` });
    expect((await send({ body: recording({ time: 99 }) })).status).toBe(200);
    expect(files()).toEqual([`${NAME}.json`]);
    const parsed = parseReplay(readFileSync(join(folder, `${NAME}.json`), 'utf8'));
    expect(parsed.ok && parsed.replay.ui).toMatchObject({ time: 99 });
  });

  it('keeps the latest version, in whatever order they arrive', async () => {
    const savedAt = STARTED + 5000;
    await Promise.all([send({ body: recording({ savedAt, time: 2 }) }), send({ body: recording({ time: 1 }) })]);
    expect((await send({ body: recording({ time: 1 }) })).status).toBe(200);
    expect(files()).toEqual([`${NAME}.json`]);
    const parsed = parseReplay(readFileSync(join(folder, `${NAME}.json`), 'utf8'));
    expect(parsed.ok && parsed.replay.ui).toMatchObject({ time: 2, savedAt });
  });

  it('never writes over a different recording, or anything else', async () => {
    mkdirSync(folder);
    writeFileSync(join(folder, `${NAME}.json`), 'something of the user');
    expect((await send()).text).toBe(`${NAME}_2.json`);
    expect((await send({ body: recording({ id: '00000002-0000' }) })).text).toBe(`${NAME}_3.json`);
    expect((await send()).text).toBe(`${NAME}_2.json`);
    expect(files()).toHaveLength(3);
    expect(readFileSync(join(folder, `${NAME}.json`), 'utf8')).toBe('something of the user');
  });
});

describe('refusals', () => {
  const refuse = async (status: number, sent: Sent) => {
    expect((await send(sent)).status, JSON.stringify(sent).slice(0, 200)).toBe(status);
    expect(files()).toEqual([]);
  };

  it('of anyone but the page itself, on this computer', async () => {
    await refuse(403, { headers: { origin: 'https://example.com' } });
    await refuse(403, { headers: { origin: 'null' } });
    await refuse(403, { headers: { origin: `http://localhost:${port + 1}` } });
    await refuse(403, { headers: { 'sec-fetch-site': 'cross-site' } });
    // A name that someone else points at this computer.
    const host = `example.com:${port}`;
    await refuse(403, { headers: { host, origin: `http://${host}` } });
    await refuse(403, { headers: { host: `localhost.example.com`, origin: 'http://localhost.example.com' } });
  });

  it('of a request without an origin', async () => {
    const status = await new Promise<number>((resolve, reject) => {
      const headers = { host: `localhost:${port}`, 'content-type': 'application/json' };
      const sending = request({ host: '127.0.0.1', port, method: 'POST', headers }, (response) => {
        response.resume();
        resolve(response.statusCode ?? 0);
      });
      sending.on('error', reject);
      sending.end(recording());
    });
    expect(status).toBe(403);
    expect(files()).toEqual([]);
  });

  it('of other methods, addresses and types', async () => {
    await refuse(405, { method: 'PUT' });
    await refuse(405, { method: 'PATCH' });
    await refuse(404, { path: '/../secret.json' });
    await refuse(404, { path: '/?name=x' });
    await refuse(415, { headers: { 'content-type': 'text/plain' } });
  });

  it('of anything that is not a recording', async () => {
    await refuse(400, { body: 'not json' });
    await refuse(400, { body: '{"format":1}' });
    await refuse(400, { body: JSON.stringify({ ...GAME, format: 2 }) });
    await refuse(400, { body: JSON.stringify(GAME) });
    await refuse(400, { body: JSON.stringify({ ...GAME, seed: '../../x', ui: newRunUi('00000001-0000', STARTED) }) });
    for (const startedAt of ['../../x', 1.5, -1, 1e300, null]) await refuse(400, { body: recording({ startedAt }) });
  });

  it('of too much, whether or not it says so first', async () => {
    const huge = recording({ junk: 'x'.repeat(MAX_BYTES) });
    const status = await send({ body: huge }).then(
      (answer) => answer.status,
      () => 'cut off',
    );
    expect([413, 'cut off']).toContain(status);
    const unannounced = await send({ body: huge, headers: { 'transfer-encoding': 'chunked' } }).then(
      (answer) => answer.status,
      () => 'cut off',
    );
    expect([413, 'cut off']).toContain(unannounced);
    expect(files()).toEqual([]);
  });

  it('of a folder that leads somewhere else', async () => {
    const elsewhere = join(root, 'elsewhere');
    mkdirSync(elsewhere);
    symlinkSync(elsewhere, folder);
    expect((await send()).status).toBe(403);
    expect(files(elsewhere)).toEqual([]);
  });

  it('to follow a link in place of a file', async () => {
    mkdirSync(folder);
    const target = join(root, 'target.json');
    writeFileSync(target, recording());
    symlinkSync(target, join(folder, `${NAME}.json`));
    expect((await send({ body: recording({ time: 5 }) })).text).toBe(`${NAME}_2.json`);
    expect(readFileSync(target, 'utf8')).toBe(recording());
  });
});

describe('the plugin', () => {
  it('is only for the dev server', () => {
    expect(replayPlugin().apply).toBe('serve');
    expect(REPLAYS_PATH.startsWith('/')).toBe(true);
  });
});
