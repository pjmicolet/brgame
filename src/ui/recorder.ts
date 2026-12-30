import { isValidSeed, parseReplay, type Replay } from '../sim/index.ts';
import type { Attempt } from './problems.ts';
import { readRunUi, type RunUi } from './runUi.ts';

/** The part of `localStorage` that is used here. */
export interface StorageLike {
  readonly length: number;
  key(index: number): string | null;
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface Recording {
  replay: Replay;
  ui: RunUi;
  /** Another version made it, and this one cannot play it. It is kept as it is, to be saved to a file. */
  isUnreadable?: boolean;
}

const PREFIX = 'brgame.replay.';
const ATTEMPT_PREFIX = 'brgame.attempt.';

/** Recordings in the browser. Each run has an entry of its own, so two tabs do not mix. */
export class RecordingStore {
  private readonly storage: StorageLike;

  constructor(storage: StorageLike) {
    this.storage = storage;
  }

  /** Everything that is recognisably a recording, latest first. The rest is left alone. */
  list(): Recording[] {
    return this.keys()
      .flatMap((key) => readRecording(this.storage.getItem(key) ?? '') ?? [])
      .sort((a, b) => b.ui.savedAt - a.ui.savedAt);
  }

  /** Throws if there is no room, even after making some. */
  save(id: string, json: string): void {
    try {
      this.storage.setItem(PREFIX + id, json);
      return;
    } catch {
      // Probably full. Runs that nobody will go on with can go, oldest first.
    }
    const closed = this.list().filter(({ ui }) => !ui.isOpen && ui.id !== id);
    while (closed.length > 0) {
      this.storage.removeItem(PREFIX + (closed.pop() as Recording).ui.id);
      try {
        this.storage.setItem(PREFIX + id, json);
        return;
      } catch {
        // Not enough yet.
      }
    }
    throw new Error('No room to save the recording');
  }

  /** Remember what is about to be worked out, in case the page never gets to the end of it. */
  setAttempt(id: string, attempt: Attempt | null): void {
    if (attempt) this.storage.setItem(ATTEMPT_PREFIX + id, JSON.stringify(attempt));
    else this.storage.removeItem(ATTEMPT_PREFIX + id);
  }

  /** What was being worked out when the page went away, if anything. Forgets it. */
  takeAttempt(id: string): Attempt | null {
    const attempt = JSON.parse(this.storage.getItem(ATTEMPT_PREFIX + id) ?? 'null') as Attempt | null;
    this.setAttempt(id, null);
    return attempt;
  }

  private keys(): string[] {
    const all = Array.from({ length: this.storage.length }, (_, i) => this.storage.key(i));
    return all.filter((key) => key !== null).filter((key) => key.startsWith(PREFIX));
  }
}

function readRecording(json: string): Recording | null {
  const parsed = parseReplay(json);
  if (!parsed.ok) return readOtherVersion(json);
  const ui = readRunUi(parsed.replay.ui);
  return ui && { replay: parsed.replay, ui };
}

/**
 * A version with other actions or another format writes what `parseReplay` refuses. Only what is
 * needed to offer it as a file is checked, and the rest must not be relied on.
 */
function readOtherVersion(json: string): Recording | null {
  try {
    const data = JSON.parse(json) as Partial<Replay>;
    const ui = readRunUi(data.ui);
    const isRun = isValidSeed(data.seed as number) && Array.isArray(data.actions) && Array.isArray(data.flags);
    return ui && isRun && typeof data.options === 'object' ? { replay: data as Replay, ui, isUnreadable: true } : null;
  } catch {
    return null;
  }
}

/** Write a recording to a file. `isUrgent` if the page may not be there much longer. */
export type Send = (json: string, isUrgent: boolean) => Promise<void>;

/** Pause between two versions of a recording sent to the server. */
const SEND_EVERY_MS = 400;

/**
 * Saves recordings without ever getting in the way: whatever goes wrong is reported once, through
 * `onFailure`, and play goes on.
 */
export class Recorder {
  /** Called at most once. */
  onFailure: (message: string) => void = () => {};
  private readonly store: RecordingStore | null;
  private readonly send: Send | null;
  private hasFailed = false;
  private isSending = false;
  private waiting: string | null = null;

  private isStored = false;

  /** `store` is null if the browser has none to offer. `send` is null if there is no server to do it. */
  constructor(store: RecordingStore | null, send: Send | null) {
    this.store = store;
    this.send = send;
  }

  get writesFiles(): boolean {
    return this.send !== null;
  }

  /** Whether the latest version is in the browser, so that it survives a reload. */
  get isKept(): boolean {
    return this.isStored;
  }

  /** `isUrgent` if the page may not be there much longer. */
  save(replay: Replay, isUrgent = false): void {
    this.isStored = false;
    try {
      const json = JSON.stringify(replay);
      if (isUrgent) this.sendNow(json);
      else this.queue(json);
      const id = readRunUi(replay.ui)?.id;
      if (!this.store || !id) throw new Error('Nowhere to save the recording');
      this.store.save(id, json);
      this.isStored = true;
    } catch {
      this.fail('This run cannot be saved in the browser.');
    }
  }

  setAttempt(id: string, attempt: Attempt | null): void {
    try {
      this.store?.setAttempt(id, attempt);
    } catch {
      // It only helps to explain a freeze.
    }
  }

  /** The server sorts out which version is newer if another is still on its way. */
  private sendNow(json: string): void {
    this.waiting = null;
    this.send?.(json, true).catch(() => {});
  }

  private queue(json: string): void {
    this.waiting = json;
    if (!this.isSending) void this.sendWaiting();
  }

  /** One at a time, skipping versions that are already out of date. */
  private async sendWaiting(): Promise<void> {
    if (!this.send) return;
    this.isSending = true;
    while (this.waiting !== null) {
      const json = this.waiting;
      this.waiting = null;
      try {
        await this.send(json, false);
      } catch {
        this.fail('This run cannot be written to replays/.');
      }
      await new Promise((resolve) => setTimeout(resolve, SEND_EVERY_MS));
    }
    this.isSending = false;
  }

  private fail(message: string): void {
    if (this.hasFailed) return;
    this.hasFailed = true;
    this.onFailure(message);
  }
}
