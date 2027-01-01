import type { Build, Replay } from '../sim/index.ts';
import { BUILD_META, BUILD_PATH, readBuild, settleBuild } from './buildText.ts';
import { Recorder, RecordingStore, type Recording } from './recorder.ts';
import type { AfterCrash } from './crashScreen.ts';
import { settleClosing } from './problems.ts';
import { REPLAYS_PATH, replayName, SAVES_META } from './replayFile.ts';
import { isRunId } from './runUi.ts';
import { matchesAddress, withSeed } from './seed.ts';

/** Everything around recording that needs the browser: what is running, and where to keep it. */

export interface Startup {
  build: Build;
  recorder: Recorder;
  /** An unfinished run to offer to go on with. */
  unfinished: Recording | null;
  /** What the player already chose to do with it, after a crash. */
  choice: AfterCrash | null;
}

export async function prepare(): Promise<Startup> {
  const store = openStore();
  const recorder = new Recorder(store, readMeta(SAVES_META) === undefined ? null : sendToServer);
  const [build, found] = await Promise.all([findBuild(), findUnfinished(store)]);
  if (!found) return { build, recorder, unfinished: null, choice: null };
  const choice = takeChoice(found.ui.id);
  const unfinished = settle(found, store, choice !== null);
  // The page may have closed before the server had the latest.
  recorder.save(unfinished.replay);
  return { build, recorder, unfinished, choice };
}

const readMeta = (name: string): string | undefined =>
  document.querySelector<HTMLMetaElement>(`meta[name="${name}"]`)?.content;

/** Add to the recording how its page went away. */
function settle(found: Recording, store: RecordingStore | null, isAfterCrash: boolean): Recording {
  const { replay, ui } = found;
  try {
    const [navigation] = performance.getEntriesByType('navigation') as PerformanceNavigationTiming[];
    const arrival = {
      isReload: navigation?.type === 'reload',
      wasDiscarded: 'wasDiscarded' in document && document.wasDiscarded === true,
      isAfterCrash,
      attempt: store?.takeAttempt(ui.id) ?? null,
    };
    const marks = settleClosing({ flags: replay.flags, ui }, replay.actions.length, arrival, Date.now());
    return { ...found, replay: { ...replay, ...marks }, ui: marks.ui };
  } catch {
    return found;
  }
}

const CHOICE_KEY = 'brgame.after-crash';

/** Leave word for the page that comes after this one. */
export function chooseAfterCrash(choice: AfterCrash, id: string, seed: number): void {
  try {
    window.history.replaceState(null, '', withSeed(window.location.search, seed));
    window.sessionStorage.setItem(CHOICE_KEY, `${choice} ${id}`);
  } catch {
    // The next page asks what to do.
  }
}

function takeChoice(id: string): AfterCrash | null {
  try {
    const [choice, chosenId] = window.sessionStorage.getItem(CHOICE_KEY)?.split(' ') ?? [];
    window.sessionStorage.removeItem(CHOICE_KEY);
    if (!isRunId(chosenId) || chosenId !== id) return null;
    return choice === 'go-on' || choice === 'start-again' ? choice : null;
  } catch {
    return null;
  }
}

/**
 * The version that this page is running. The dev server serves files as they are at that moment,
 * so if anything changed while the page was loading, nobody can tell which version it got.
 */
async function findBuild(): Promise<Build> {
  const loaded = readBuild(readMeta(BUILD_META));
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

/** Browsers let this much be sent by a page that is going away. */
const MOST_AFTER_CLOSING = 60_000;

async function sendToServer(json: string, isUrgent: boolean): Promise<void> {
  const headers = { 'content-type': 'application/json' };
  const body = new Blob([json]);
  const keepalive = isUrgent && body.size <= MOST_AFTER_CLOSING;
  const response = await fetch(REPLAYS_PATH, { method: 'POST', headers, body, keepalive });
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
