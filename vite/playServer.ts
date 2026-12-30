import { readdirSync, readFileSync } from 'node:fs';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { extname, join, sep } from 'node:path';
import { parseReplay } from '../src/sim/index.ts';
import { REPLAYS_PATH, SAVES_META } from '../src/ui/replayFile.ts';
import { ABOUT_PATH } from './playPort.ts';
import { isLocalRequest, replayHandler } from './replays.ts';

/** Serves the stable build in `play/`. Built into one file there, so edits elsewhere never reach it. */

const TYPES: Readonly<Record<string, string>> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.png': 'image/png',
  '.flac': 'audio/flac',
};

/** Every file of the game, by address. Read once, so the game cannot change while it is played. */
function readGame(folder: string): Map<string, { type: string; body: Buffer }> {
  const files = new Map<string, { type: string; body: Buffer }>();
  for (const entry of readdirSync(folder, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const path = join(entry.parentPath, entry.name);
    const address = path.slice(folder.length).split(sep).join('/');
    files.set(address, { type: TYPES[extname(path)] ?? 'application/octet-stream', body: readFileSync(path) });
  }
  const index = files.get('/index.html');
  if (!index) throw new Error(`There is no game in ${folder}`);
  const tag = `<meta name="${SAVES_META}" content="yes">`;
  const page = { ...index, body: Buffer.from(index.body.toString('utf8').replace('</head>', `${tag}</head>`)) };
  return files.set('/index.html', page).set('/', page);
}

/** `play` is the folder with the build, and recordings go to `replays`. */
export function createPlayServer(play: string, replays: string): Server {
  const files = readGame(join(play, 'game'));
  const save = replayHandler(replays, parseReplay);
  return createServer((request, response) => {
    const path = (request.url ?? '/').split('?')[0] as string;
    if (path === REPLAYS_PATH) save(request, response);
    else answer(request, response, path);
  });

  function answer(request: IncomingMessage, response: ServerResponse, path: string): void {
    const send = (status: number, type: string, body: string | Buffer) => {
      response.writeHead(status, {
        'content-type': type,
        'content-length': Buffer.byteLength(body),
        'cache-control': 'no-cache',
        'x-content-type-options': 'nosniff',
      });
      response.end(request.method === 'HEAD' ? undefined : body);
    };
    if (!isLocalRequest(request)) return send(403, 'text/plain', 'Only for this computer');
    if (request.method !== 'GET' && request.method !== 'HEAD') return send(405, 'text/plain', 'Only GET');
    if (path === ABOUT_PATH) return send(200, 'application/json', JSON.stringify({ play }));
    const file = files.get(path);
    if (!file) return send(404, 'text/plain', 'No such file');
    send(200, file.type, file.body);
  }
}
