import type { StorageLike } from './recorder.ts';

/** `quiet` is for searching a place. `silent` keeps the place in the music, to go on from there. */
export type Loudness = 'full' | 'quiet' | 'silent';

/** How much of the recording's own volume each comes out at. */
const GAINS: Readonly<Record<Loudness, number>> = { full: 0.4, quiet: 0.16, silent: 0 };
/** Time to go from one loudness to another. */
export const MUSIC_FADE_MS = 700;
/** Muting should feel like a switch, but without a click. */
const MUTE_FADE_MS = 80;
/** Time after a fade before everything stops, for what is already on its way to the speakers. */
const SETTLE_MS = 50;
const MUTED_KEY = 'brgame.music-muted';

/** What this needs from the browser, so that tests can do without one. */
export interface MusicSource {
  load(): Promise<ArrayBuffer>;
  /** Called on a key or click, because browsers allow no sound before that. */
  createContext(): SoundContext;
  storage: Pick<StorageLike, 'getItem' | 'setItem'> | null;
}

/** The part of `AudioContext` that is used here. */
export interface SoundContext {
  readonly currentTime: number;
  readonly destination: object;
  createGain(): Gain;
  createBufferSource(): { buffer: object | null; loop: boolean; connect(to: object): unknown; start(): void };
  decodeAudioData(file: ArrayBuffer): Promise<object>;
  resume(): Promise<void>;
  suspend(): Promise<void>;
  close(): Promise<void>;
}

interface Gain {
  readonly gain: {
    value: number;
    cancelScheduledValues(time: number): unknown;
    setValueAtTime(value: number, time: number): unknown;
    linearRampToValueAtTime(value: number, time: number): unknown;
  };
  connect(to: object): unknown;
}

interface Sound {
  context: SoundContext;
  gain: Gain;
}

interface Fade {
  from: number;
  to: number;
  /** In seconds on the clock of the context, which stands still while that is suspended. */
  start: number;
  end: number;
}

/**
 * The world theme. There is one for each page, with one sound that plays from the first key or click
 * until the page goes away. It is never started again, only suspended while nothing can be heard.
 * Whatever goes wrong here, the game carries on without music.
 */
export class Music {
  private readonly source: MusicSource;
  private readonly file: Promise<ArrayBuffer | null>;
  private sound: Sound | null = null;
  private isReady = false;
  private hasFailed = false;
  private loudness: Loudness = 'silent';
  private muted = false;
  private fade: Fade = { from: 0, to: 0, start: 0, end: 0 };
  private suspending: ReturnType<typeof setTimeout> | undefined;

  constructor(source: MusicSource) {
    this.source = source;
    // Fetched ahead of the first key, and caught here, since an error nobody catches counts as a crash.
    this.file = source.load().catch(() => null);
    try {
      this.muted = source.storage?.getItem(MUTED_KEY) === 'yes';
    } catch {
      // Not remembered, then.
    }
  }

  get isMuted(): boolean {
    return this.muted;
  }

  /** Can be called as often as is convenient. */
  setLoudness(loudness: Loudness): void {
    if (loudness === this.loudness) return;
    this.loudness = loudness;
    this.update(MUSIC_FADE_MS);
  }

  toggleMute(): void {
    this.muted = !this.muted;
    try {
      this.source.storage?.setItem(MUTED_KEY, this.muted ? 'yes' : 'no');
    } catch {
      // It still works until the page is closed.
    }
    this.update(MUTE_FADE_MS);
  }

  /** Call on every key and click. The first starts the music, and later ones bring it back if the browser stopped it. */
  onGesture(): void {
    if (this.hasFailed) return;
    if (!this.sound) void this.start();
    else if (this.isReady && this.target() > 0) this.wake(this.sound);
  }

  private async start(): Promise<void> {
    try {
      const context = this.source.createContext();
      const gain = context.createGain();
      gain.gain.value = 0;
      gain.connect(context.destination);
      this.sound = { context, gain };
      const file = await this.file;
      if (!file) throw new Error('No music');
      const loop = context.createBufferSource();
      loop.buffer = await context.decodeAudioData(file);
      loop.loop = true;
      loop.connect(gain);
      loop.start();
      this.isReady = true;
      this.update(MUSIC_FADE_MS);
    } catch {
      this.hasFailed = true;
      this.sound?.context.close().catch(() => {});
      this.sound = null;
    }
  }

  private target(): number {
    return this.muted ? 0 : GAINS[this.loudness];
  }

  /** Head for the volume that things call for now, from wherever it is. */
  private update(duration: number): void {
    const { sound } = this;
    if (!sound || !this.isReady) return;
    clearTimeout(this.suspending);
    const { currentTime: start } = sound.context;
    const { gain } = sound.gain;
    const from = this.volumeAt(start);
    const to = this.target();
    const length = from === to ? 0 : duration;
    this.fade = { from, to, start, end: start + length / 1000 };
    // Worked out here, because not every browser says where a fade has got to.
    gain.cancelScheduledValues(start);
    gain.setValueAtTime(from, start);
    if (length > 0) gain.linearRampToValueAtTime(to, this.fade.end);
    if (to > 0) this.wake(sound);
    else this.suspending = setTimeout(() => void sound.context.suspend().catch(() => {}), length + SETTLE_MS);
  }

  private volumeAt(time: number): number {
    const { from, to, start, end } = this.fade;
    return time >= end ? to : from + ((to - from) * (time - start)) / (end - start);
  }

  /** Does nothing if it is running. Its state may not say so yet if it was suspended just now. */
  private wake({ context }: Sound): void {
    context.resume().catch(() => {});
  }
}
