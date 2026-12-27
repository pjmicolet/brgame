import { randomUUID } from 'node:crypto';
import { lstat, mkdir, readFile, realpath, rename, rm, writeFile } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { basename, dirname, join } from 'node:path';
import type { Plugin } from 'vite';
import type { ParsedReplay } from '../src/sim/index.ts';
import { isStartTime, replayName, REPLAYS_PATH, SAVES_META } from '../src/ui/replayFile.ts';

/** Far more than a run of seven days takes up. */
export const MAX_BYTES = 4 * 1024 * 1024;
/** Different runs that can start in the same second on the same island. */
const MAX_NAMESAKES = 9;

const LOCAL_HOST = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/;
const LOCAL_ADDRESSES = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);

/** Sent to this computer, by its own name. Another name could be a web site pointing here. */
export const isLocalRequest = ({ headers, socket }: IncomingMessage): boolean =>
  LOCAL_HOST.test(headers.host ?? '') && LOCAL_ADDRESSES.has(socket.remoteAddress ?? '');

class Refusal extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

/** Let the game write its recordings to `replays/`, with the dev server. The play server has its own. */
export function replayPlugin(): Plugin {
  return {
    name: 'brgame-replays',
    apply: 'serve',
    transformIndexHtml() {
      return [{ tag: 'meta', attrs: { name: SAVES_META, content: 'yes' }, injectTo: 'head' }];
    },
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
  /** One at a time, so that two versions of a recording cannot get in each other's way. */
  let writing: Promise<unknown> = Promise.resolve();
  const save: Save = (...recording) => {
    const saved = writing.then(() => write(folder, ...recording));
    writing = saved.catch(() => {});
    return saved;
  };
  return (request: IncomingMessage, response: ServerResponse): void => {
    const answer = (status: number, text: string) => {
      response.statusCode = status;
      response.setHeader('content-type', 'text/plain');
      // Whatever is left of a refused request is not worth reading.
      if (status >= 400) response.setHeader('connection', 'close');
      response.end(text);
    };
    receive(request, parse, save).then(
      (name) => answer(200, name),
      (error: unknown) => {
        if (error instanceof Refusal) answer(error.status, error.message);
        else answer(500, 'Could not write the recording');
      },
    );
  };
}

type Save = (name: string, id: string, savedAt: number, json: string) => Promise<string>;

async function receive(request: IncomingMessage, parse: Parse, save: Save): Promise<string> {
  checkSender(request);
  const parsed = await parse(await readBody(request));
  if (!parsed.ok) throw new Refusal(400, parsed.error);
  const { replay } = parsed;
  const { id, startedAt, savedAt } = (replay.ui ?? {}) as Readonly<Record<string, unknown>>;
  if (typeof id !== 'string' || !isStartTime(startedAt)) {
    throw new Refusal(400, 'The recording does not say which run it is of');
  }
  const version = typeof savedAt === 'number' ? savedAt : 0;
  return save(replayName(startedAt, replay.seed), id, version, JSON.stringify(replay));
}

/** Only the game's own page, open on this computer, may write files. */
function checkSender(request: IncomingMessage): void {
  const { method, url, headers } = request;
  const { host = '', origin } = headers;
  if (!isLocalRequest(request)) throw new Refusal(403, 'Only for this computer');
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
async function write(folder: string, name: string, id: string, savedAt: number, json: string): Promise<string> {
  await mkdir(folder, { recursive: true });
  const expected = join(await realpath(dirname(folder)), basename(folder));
  if ((await realpath(folder)) !== expected) throw new Refusal(403, 'The folder leads somewhere else');
  for (let i = 1; i <= MAX_NAMESAKES; i++) {
    const file = `${name}${i === 1 ? '' : `_${i}`}.json`;
    const path = join(folder, file);
    const existing = await look(path);
    if (existing !== null && existing.id !== id) continue;
    // A page that goes away sends its last version in a hurry, which may overtake an earlier one.
    if (existing && existing.savedAt > savedAt) return file;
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

/** Which recording is there, if any. Its id is null for anything else. */
async function look(path: string): Promise<{ id: string | null; savedAt: number } | null> {
  try {
    if (!(await lstat(path)).isFile()) return { id: null, savedAt: 0 };
    const { id, savedAt } = JSON.parse(await readFile(path, 'utf8'))?.ui ?? {};
    return { id: typeof id === 'string' ? id : null, savedAt: typeof savedAt === 'number' ? savedAt : 0 };
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'ENOENT' ? null : { id: null, savedAt: 0 };
  }
}
