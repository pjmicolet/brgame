import { parseReplay, type Replay } from '../sim/index.ts';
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
}

const PREFIX = 'brgame.replay.';

/** Recordings in the browser. Each run has an entry of its own, so two tabs do not mix. */
export class RecordingStore {
  private readonly storage: StorageLike;

  constructor(storage: StorageLike) {
    this.storage = storage;
  }

  /** Everything that can be read, latest first. The rest is left alone. */
  list(): Recording[] {
    return this.keys()
      .flatMap((key) => {
        const parsed = parseReplay(this.storage.getItem(key) ?? '');
        const ui = parsed.ok ? readRunUi(parsed.replay.ui) : null;
        return parsed.ok && ui ? [{ replay: parsed.replay, ui }] : [];
      })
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

  private keys(): string[] {
    const all = Array.from({ length: this.storage.length }, (_, i) => this.storage.key(i));
    return all.filter((key) => key !== null).filter((key) => key.startsWith(PREFIX));
  }
}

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
  private readonly send: ((json: string) => Promise<void>) | null;
  private hasFailed = false;
  private isSending = false;
  private waiting: string | null = null;

  /** `store` is null if the browser has none to offer. `send` is null without a dev server. */
  constructor(store: RecordingStore | null, send: ((json: string) => Promise<void>) | null) {
    this.store = store;
    this.send = send;
  }

  get writesFiles(): boolean {
    return this.send !== null;
  }

  save(replay: Replay): void {
    try {
      const json = JSON.stringify(replay);
      this.queue(json);
      const id = readRunUi(replay.ui)?.id;
      if (!this.store || !id) throw new Error('Nowhere to save the recording');
      this.store.save(id, json);
    } catch {
      this.fail('This run cannot be saved in the browser.');
    }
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
        await this.send(json);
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
