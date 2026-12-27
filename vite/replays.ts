import { randomUUID } from 'node:crypto';
import { lstat, mkdir, readFile, realpath, rename, rm, writeFile } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { basename, dirname, join } from 'node:path';
import type { Plugin } from 'vite';
import type { ParsedReplay } from '../src/sim/index.ts';
import { isStartTime, replayName, REPLAYS_PATH } from '../src/ui/replayFile.ts';

/** Far more than a run of seven days takes up. */
export const MAX_BYTES = 4 * 1024 * 1024;
/** Different runs that can start in the same second on the same island. */
const MAX_NAMESAKES = 9;

const LOCAL_HOST = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/;
const LOCAL_ADDRESSES = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);

class Refusal extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

/** Let the game write its recordings to `replays/`. Only the dev server has this. */
export function replayPlugin(): Plugin {
  return {
    name: 'brgame-replays',
    apply: 'serve',
    configureServer(server) {
      const folder = join(server.config.root, 'replays');
      // Loaded through the server, so that it is current and a change does not restart the server.
      const parse = async (json: string): Promise<ParsedReplay> =>
        (await server.ssrLoadModule('/src/sim/index.ts')).parseReplay(json);
      server.middlewares.use(REPLAYS_PATH, replayHandler(folder, parse));
    },
  };
}

type Parse = (json: string) => ParsedReplay | Promise<ParsedReplay>;

/** Answers with the name of the file, or with the reason for refusing. */
export function replayHandler(folder: string, parse: Parse) {
  return (request: IncomingMessage, response: ServerResponse): void => {
    const answer = (status: number, text: string) => {
      response.statusCode = status;
      response.setHeader('content-type', 'text/plain');
      // Whatever is left of a refused request is not worth reading.
      if (status >= 400) response.setHeader('connection', 'close');
      response.end(text);
    };
    receive(request, folder, parse).then(
      (name) => answer(200, name),
      (error: unknown) => {
        if (error instanceof Refusal) answer(error.status, error.message);
        else answer(500, 'Could not write the recording');
      },
    );
  };
}

async function receive(request: IncomingMessage, folder: string, parse: Parse): Promise<string> {
  checkSender(request);
  const parsed = await parse(await readBody(request));
  if (!parsed.ok) throw new Refusal(400, parsed.error);
  const { replay } = parsed;
  const { id, startedAt } = (replay.ui ?? {}) as { id?: unknown; startedAt?: unknown };
  if (typeof id !== 'string' || !isStartTime(startedAt)) {
    throw new Refusal(400, 'The recording does not say which run it is of');
  }
  return write(folder, replayName(startedAt, replay.seed), id, JSON.stringify(replay));
}

/** Only the game's own page, open on this computer, may write files. */
function checkSender({ method, url, headers, socket }: IncomingMessage): void {
  const { host = '', origin } = headers;
  const isLocal = LOCAL_HOST.test(host) && LOCAL_ADDRESSES.has(socket.remoteAddress ?? '');
  if (!isLocal) throw new Refusal(403, 'Only for this computer');
  const isSameOrigin = origin === `http://${host}` || origin === `https://${host}`;
  if (!isSameOrigin || (headers['sec-fetch-site'] ?? 'same-origin') !== 'same-origin') {
    throw new Refusal(403, 'Only for the game itself');
  }
  if (url !== undefined && url !== '/' && url !== REPLAYS_PATH) throw new Refusal(404, 'No such address');
  if (method !== 'POST') throw new Refusal(405, 'Only POST');
  if (headers['content-type']?.split(';')[0]?.trim() !== 'application/json') {
    throw new Refusal(415, 'Only JSON');
  }
  if (Number(headers['content-length'] ?? 0) > MAX_BYTES) throw new Refusal(413, 'Too large');
}

async function readBody(request: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request.iterator({ destroyOnReturn: false }) as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size > MAX_BYTES) throw new Refusal(413, 'Too large');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

/** The name is made here from numbers, and nothing in the request can lead out of the folder. */
async function write(folder: string, name: string, id: string, json: string): Promise<string> {
  await mkdir(folder, { recursive: true });
  const expected = join(await realpath(dirname(folder)), basename(folder));
  if ((await realpath(folder)) !== expected) throw new Refusal(403, 'The folder leads somewhere else');
  for (let i = 1; i <= MAX_NAMESAKES; i++) {
    const file = `${name}${i === 1 ? '' : `_${i}`}.json`;
    const path = join(folder, file);
    if (!(await isFreeFor(path, id))) continue;
    // Written whole and then moved into place, so that a crash cannot leave half a recording.
    const temporary = join(folder, `.${randomUUID()}.tmp`);
    try {
      await writeFile(temporary, json, { flag: 'wx' });
      await rename(temporary, path);
    } catch (error) {
      await rm(temporary, { force: true });
      throw error;
    }
    return file;
  }
  throw new Refusal(409, 'Other recordings already have this name');
}

/** Whether there is nothing yet, or an earlier version of the same recording. */
async function isFreeFor(path: string, id: string): Promise<boolean> {
  try {
    if (!(await lstat(path)).isFile()) return false;
    return JSON.parse(await readFile(path, 'utf8'))?.ui?.id === id;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'ENOENT';
  }
}
