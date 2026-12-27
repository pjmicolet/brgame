import type { Build, Replay } from '../sim/index.ts';
import { BUILD_META, BUILD_PATH, readBuild, settleBuild } from './buildText.ts';
import { Recorder, RecordingStore, type Recording } from './recorder.ts';
import { REPLAYS_PATH, replayName } from './replayFile.ts';
import { matchesAddress } from './seed.ts';

/** Everything around recording that needs the browser: what is running, and where to keep it. */

export interface Startup {
  build: Build;
  recorder: Recorder;
  /** An unfinished run to offer to go on with. */
  unfinished: Recording | null;
}

export async function prepare(): Promise<Startup> {
  const store = openStore();
  const recorder = new Recorder(store, import.meta.env.DEV ? sendToServer : null);
  const [build, unfinished] = await Promise.all([findBuild(), findUnfinished(store)]);
  // The page may have closed before the server had the latest.
  if (unfinished) recorder.save(unfinished.replay);
  return { build, recorder, unfinished };
}

/**
 * The version that this page is running. The dev server serves files as they are at that moment,
 * so if anything changed while the page was loading, nobody can tell which version it got.
 */
async function findBuild(): Promise<Build> {
  const loaded = readBuild(document.querySelector<HTMLMetaElement>(`meta[name="${BUILD_META}"]`)?.content);
  if (!import.meta.env.DEV) return loaded;
  try {
    const response = await fetch(BUILD_PATH);
    return settleBuild(loaded, readBuild(await response.text()));
  } catch {
    return { ...loaded, isDirty: true };
  }
}

function openStore(): RecordingStore | null {
  try {
    return new RecordingStore(window.localStorage);
  } catch {
    return null;
  }
}

async function findUnfinished(store: RecordingStore | null): Promise<Recording | null> {
  try {
    for (const recording of store?.list() ?? []) {
      const isWanted = recording.ui.isOpen && matchesAddress(window.location.search, recording.replay);
      if (isWanted && (await claim(recording.ui.id))) return recording;
    }
  } catch {
    // A new run is always possible.
  }
  return null;
}

/** After a reload, the page before may take a moment to let go. */
const CLAIM_MS = 800;

/** Keep a run to this tab for as long as it is open. False if another tab has it. */
export function claim(id: string): Promise<boolean> {
  return new Promise((resolve) => {
    if (!navigator.locks) {
      resolve(true);
      return;
    }
    const hold = () => {
      resolve(true);
      return new Promise<never>(() => {});
    };
    navigator.locks
      .request(`brgame.${id}`, { signal: AbortSignal.timeout(CLAIM_MS) }, hold)
      .catch(() => resolve(false));
  });
}

async function sendToServer(json: string): Promise<void> {
  const headers = { 'content-type': 'application/json' };
  const response = await fetch(REPLAYS_PATH, { method: 'POST', headers, body: json });
  if (!response.ok) throw new Error(await response.text());
}

/** Hand the recording to the player as a file. */
export function download(replay: Replay, startedAt: number): void {
  const url = URL.createObjectURL(new Blob([JSON.stringify(replay)], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `${replayName(startedAt, replay.seed)}.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
