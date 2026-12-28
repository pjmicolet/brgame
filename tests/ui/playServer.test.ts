import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, request, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createGame, startReplay } from '../../src/sim/index.ts';
import { REPLAYS_PATH, SAVES_META } from '../../src/ui/replayFile.ts';
import { newRunUi } from '../../src/ui/runUi.ts';
import { whoHasPort } from '../../vite/playPort.ts';
import { createPlayServer } from '../../vite/playServer.ts';

let root: string;
let play: string;
let server: Server;
let port: number;

const listen = (some: Server) =>
  new Promise<number>((resolve) => {
    some.listen(0, '127.0.0.1', () => resolve((some.address() as AddressInfo).port));
  });

beforeEach(async () => {
  root = mkdtempSync(join(tmpdir(), 'brgame-'));
  play = join(root, 'play');
  mkdirSync(join(play, 'game', 'assets'), { recursive: true });
  writeFileSync(join(play, 'game', 'index.html'), '<html><head><title>x</title></head></html>');
  writeFileSync(join(play, 'game', 'assets', 'a.js'), 'run()');
  writeFileSync(join(play, 'game', 'assets', 'a.flac'), 'music');
  writeFileSync(join(play, 'secret.txt'), 'secret');
  server = createPlayServer(play, join(root, 'replays'));
  port = await listen(server);
});
afterEach(async () => {
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
  rmSync(root, { recursive: true });
});

function ask(path: string, method = 'GET', headers: Record<string, string> = {}, body?: string) {
  return new Promise<{ status: number; type: string | undefined; text: string }>((resolve, reject) => {
    const all = { host: `127.0.0.1:${port}`, ...headers };
    const asking = request({ host: '127.0.0.1', port, method, path, headers: all }, (response) => {
      let text = '';
      response.on('data', (chunk) => (text += chunk));
      response.on('end', () => {
        resolve({ status: response.statusCode ?? 0, type: response.headers['content-type'], text });
      });
    });
    asking.on('error', reject);
    asking.end(body);
  });
}

describe('the play server', () => {
  it('serves the game, and tells it that recordings become files', async () => {
    const page = await ask('/?seed=3');
    expect(page).toMatchObject({ status: 200, type: 'text/html; charset=utf-8' });
    expect(page.text).toContain(`<meta name="${SAVES_META}"`);
    expect(await ask('/assets/a.js')).toMatchObject({ status: 200, type: 'text/javascript; charset=utf-8', text: 'run()' });
    expect(await ask('/assets/a.flac')).toMatchObject({ status: 200, type: 'audio/flac', text: 'music' });
  });

  it('keeps the same game while it runs, whatever happens to the files', async () => {
    rmSync(join(play, 'game'), { recursive: true });
    expect((await ask('/assets/a.js')).text).toBe('run()');
  });

  it('serves nothing else, and nobody else', async () => {
    for (const path of ['/secret.txt', '/../secret.txt', '/%2e%2e/secret.txt', '/assets/../../secret.txt', '/assets']) {
      expect((await ask(path)).status, path).toBe(404);
    }
    expect((await ask('/', 'POST')).status).toBe(405);
    expect((await ask('/', 'GET', { host: `example.com:${port}` })).status).toBe(403);
  });

  it('saves recordings from its own page only', async () => {
    const replay = startReplay({ commit: 'unknown', isDirty: true }, 3, { contestants: 1 }, createGame(3, { contestants: 1 }));
    const body = JSON.stringify({ ...replay, ui: newRunUi('00000001-0000', Date.UTC(2026, 11, 27)) });
    const own = { origin: `http://127.0.0.1:${port}`, 'content-type': 'application/json' };
    expect((await ask(REPLAYS_PATH, 'POST', { ...own, origin: 'https://example.com' }, body)).status).toBe(403);
    expect((await ask(REPLAYS_PATH, 'POST', own, '{}')).status).toBe(400);
    expect((await ask(REPLAYS_PATH)).status).toBe(403);
    expect(readdirSync(root)).toEqual(['play']);
    expect((await ask(REPLAYS_PATH, 'POST', own, body)).status).toBe(200);
    expect(readdirSync(join(root, 'replays'))).toHaveLength(1);
  });

  it('can be told apart from anything else on its port', async () => {
    expect(await whoHasPort(play, port)).toBe('this');
    expect(await whoHasPort(join(root, 'another'), port)).toBe('other');
    const stranger = createServer((_, response) => response.end('hello'));
    expect(await whoHasPort(play, await listen(stranger))).toBe('other');
    const free = (stranger.address() as AddressInfo).port;
    stranger.closeAllConnections();
    await new Promise((resolve) => stranger.close(resolve));
    expect(await whoHasPort(play, free)).toBe('nobody');
  });
});
