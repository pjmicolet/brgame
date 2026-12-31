import type { LargeLook } from '../sim/index.ts';
import type { StorageLike } from './recorder.ts';
import type { BufferSource, Gain, Recording, SoundContext } from './soundContext.ts';

/** `quiet` is for searching a place. `silent` keeps the place in the music, to go on from there. */
export type Loudness = 'full' | 'quiet' | 'silent';

/** Whose music it is: the island's, a large place's by its look, that of the pages before a run, or of a killer's ambush. */
export type Theme = 'world' | LargeLook | 'opening' | 'ambush';

/** What is played once on the way into a large place, and the loop that follows. */
type PlaceFiles = readonly [intro: ArrayBuffer, main: ArrayBuffer];

/** How much of the recording's own volume each comes out at. */
const GAINS: Readonly<Record<Loudness, number>> = { full: 0.4, quiet: 0.16, silent: 0 };
/** Time to go from one loudness to another. */
export const MUSIC_FADE_MS = 700;
/** Muting and leaving the tab should feel like a switch, but without a click. */
const SWITCH_FADE_MS = 80;
/** Time after a fade before everything stops, for what is already on its way to the speakers. */
const SETTLE_MS = 50;
/** Time to get an old copy out of the way, when the player is back before it has faded. */
const CUT_MS = 80;
/** How far ahead a recording is started, so that the next one can follow it to the sample. */
const LEAD_S = 0.05;
const MUTED_KEY = 'brgame.music-muted';

/** What this needs from the browser, so that tests can do without one. */
export interface MusicSource {
  load(): Promise<ArrayBuffer>;
  /** The music of the large places, for each look that has tracks of its own or lends them: see `largeArt.ts`. */
  places?: Readonly<Partial<Record<LargeLook, () => Promise<PlaceFiles>>>>;
  /** The loop for the pages before a run. */
  loadOpening?(): Promise<ArrayBuffer>;
  /** The loop for a killer's ambush. */
  loadAmbush?(): Promise<ArrayBuffer>;
  /** Called on a key or click, because browsers allow no sound before that. */
  createContext(): SoundContext;
  storage: Pick<StorageLike, 'getItem' | 'setItem'> | null;
}

interface Fade {
  from: number;
  to: number;
  /** In seconds on the clock of the context, which stands still while that is suspended. */
  start: number;
  end: number;
}

/** One time through a track, from its beginning. */
interface Voice {
  gain: Gain;
  sources: BufferSource[];
  fade: Fade;
}

/**
 * The world theme, the music of the large places, the opening's and the ambush's. There is one of these for each page.
 * The world theme starts once and is never started again. A large place's starts over on each visit, and the others
 * each time. Each has a context of its own, which is suspended while it cannot be heard, so that it goes on from there.
 * Whatever goes wrong here, the game carries on without music.
 */
export class Music {
  private readonly source: MusicSource;
  private readonly world: Track;
  private readonly places: readonly (readonly [LargeLook, Track])[];
  private readonly opening: Track | null;
  private readonly ambush: Track | null;
  private loudness: Loudness = 'silent';
  private theme: Theme = 'world';
  private isNewVisit = false;
  private muted = false;
  private isHidden = false;

  constructor(source: MusicSource) {
    this.source = source;
    const track = (theme: Theme, files: Promise<readonly ArrayBuffer[]>, isSudden: boolean) =>
      new Track(files, () => source.createContext(), () => (this.theme === theme ? this.volume() : 0), isSudden);
    this.world = track('world', source.load().then((file) => [file]), false);
    // The others are not faded in, which would take the edge off their first notes.
    this.places = Object.entries(source.places ?? {}).map(([look, load]) => [look as LargeLook, track(look as LargeLook, load(), true)]);
    const opening = source.loadOpening?.().then((file) => [file]);
    this.opening = opening ? track('opening', opening, true) : null;
    const ambush = source.loadAmbush?.().then((file) => [file]);
    this.ambush = ambush ? track('ambush', ambush, true) : null;
    try {
      this.muted = source.storage?.getItem(MUTED_KEY) === 'yes';
    } catch {
      // Not remembered, then.
    }
  }

  get isMuted(): boolean {
    return this.muted;
  }

  /** Can be called as often as is convenient. `loudness` is that of the `theme` that goes with what is on screen. */
  setLoudness(loudness: Loudness, theme: Theme = this.theme): void {
    if (loudness === this.loudness && theme === this.theme && !this.isNewVisit) return;
    this.loudness = loudness;
    this.theme = theme;
    this.isNewVisit = false;
    this.update(MUSIC_FADE_MS);
  }

  /** Another run is on screen, so what it has is not the same visit, opening or ambush as before. */
  newVisit(): void {
    for (const [, track] of this.places) track.end(MUSIC_FADE_MS);
    this.opening?.end(MUSIC_FADE_MS);
    this.ambush?.end(MUSIC_FADE_MS);
    this.isNewVisit = true;
  }

  toggleMute(): void {
    this.muted = !this.muted;
    try {
      this.source.storage?.setItem(MUTED_KEY, this.muted ? 'yes' : 'no');
    } catch {
      // It still works until the page is closed.
    }
    this.update(SWITCH_FADE_MS);
  }

  /** Nothing is heard from a tab in the background, and all of it goes on from where it was when that is back. */
  setHidden(isHidden: boolean): void {
    if (isHidden === this.isHidden) return;
    this.isHidden = isHidden;
    this.update(SWITCH_FADE_MS);
  }

  /** Call on every key and click. The first starts the music, and later ones bring it back if the browser stopped it. */
  onGesture(): void {
    this.world.onGesture();
    for (const [, track] of this.places) track.onGesture();
    this.opening?.onGesture();
    this.ambush?.onGesture();
  }

  private volume(): number {
    return this.muted || this.isHidden ? 0 : GAINS[this.loudness];
  }

  private update(duration: number): void {
    // An ambush only interrupts a visit to a large place, whose music goes on afterwards.
    for (const [look, track] of this.places) if (this.theme !== look && this.theme !== 'ambush') track.end(duration);
    if (this.theme !== 'opening') this.opening?.end(duration);
    if (this.theme !== 'ambush') this.ambush?.end(duration);
    this.world.head(duration);
    for (const [, track] of this.places) track.head(duration);
    this.opening?.head(duration);
    this.ambush?.head(duration);
  }
}

/** Recordings that are played one after the other, the last of them over and over, in a context of their own. */
class Track {
  private readonly files: Promise<readonly ArrayBuffer[] | null>;
  private readonly createContext: () => SoundContext;
  /** The volume that things call for now. */
  private readonly target: () => number;
  private readonly isSudden: boolean;
  private context: SoundContext | null = null;
  /** Null until they are decoded. */
  private parts: Recording[] | null = null;
  private hasFailed = false;
  private voice: Voice | null = null;
  /** The last one to be ended, which may still be fading. */
  private leaving: Voice | null = null;
  private suspending: ReturnType<typeof setTimeout> | undefined;

  constructor(files: Promise<readonly ArrayBuffer[]>, createContext: () => SoundContext, target: () => number, isSudden: boolean) {
    // Fetched ahead of the first key, and caught here, since an error nobody catches counts as a crash.
    this.files = files.catch(() => null);
    this.createContext = createContext;
    this.target = target;
    this.isSudden = isSudden;
  }

  onGesture(): void {
    if (this.hasFailed) return;
    if (!this.context) void this.open();
    else if (this.parts && this.target() > 0) this.wake(this.context);
  }

  /** Head for the volume that things call for now, from wherever it is. It starts when first it can be heard. */
  head(duration: number): void {
    const { context } = this;
    if (!context || !this.parts) return;
    clearTimeout(this.suspending);
    const to = this.target();
    if (to > 0 && !this.voice) this.voice = this.begin(context, this.parts, this.isSudden ? to : 0);
    const { voice, leaving } = this;
    const now = context.currentTime;
    if (voice) this.ramp(voice, to, duration, now);
    if (to > 0) return this.wake(context);
    // Muting while it fades away cuts that short.
    if (leaving && leaving.fade.end > now + duration / 1000) this.drop(leaving, duration, now);
    const end = Math.max(now, voice?.fade.end ?? 0, this.leaving?.fade.end ?? 0);
    this.suspending = setTimeout(() => void context.suspend().catch(() => {}), (end - now) * 1000 + SETTLE_MS);
  }

  /** Fade away what is playing, for good. The next time starts from the beginning. */
  end(duration: number): void {
    const { context, voice } = this;
    if (!context || !voice) return;
    this.drop(voice, duration, context.currentTime);
    this.leaving = voice;
    this.voice = null;
  }

  private async open(): Promise<void> {
    try {
      const context = this.createContext();
      this.context = context;
      const files = await this.files;
      if (!files) throw new Error('No music');
      this.parts = await Promise.all(files.map((file) => context.decodeAudioData(file)));
      this.head(MUSIC_FADE_MS);
    } catch {
      this.hasFailed = true;
      this.context?.close().catch(() => {});
      this.context = null;
    }
  }

  private begin(context: SoundContext, parts: readonly Recording[], volume: number): Voice {
    const now = context.currentTime;
    const { leaving } = this;
    let start = now + LEAD_S;
    // Never two at once.
    if (leaving && volumeAt(leaving.fade, now) > 0) {
      this.drop(leaving, CUT_MS, now);
      start = now + CUT_MS / 1000;
    }
    const gain = context.createGain();
    gain.gain.value = 0;
    gain.connect(context.destination);
    let at = start;
    const sources = parts.map((part, index) => {
      const source = context.createBufferSource();
      source.buffer = part;
      source.loop = index === parts.length - 1;
      source.connect(gain);
      // Set ahead on the clock of the context, so that there is no gap and no overlap.
      source.start(at);
      at += part.duration;
      return source;
    });
    return { gain, sources, fade: { from: volume, to: volume, start, end: start } };
  }

  private drop(voice: Voice, duration: number, now: number): void {
    this.ramp(voice, 0, duration, now);
    // Stopped by then even if it had yet to start, so that it is never in the way of the next.
    const at = Math.min(voice.fade.end, now + duration / 1000);
    for (const source of voice.sources) source.stop(at);
  }

  private ramp(voice: Voice, to: number, duration: number, now: number): void {
    const { gain } = voice.gain;
    // Worked out here, because not every browser says where a fade has got to.
    const from = volumeAt(voice.fade, now);
    // One that has yet to start does not fade before it does.
    const start = Math.max(now, voice.fade.start);
    const end = start + (from === to ? 0 : duration / 1000);
    voice.fade = { from, to, start, end };
    gain.cancelScheduledValues(now);
    gain.setValueAtTime(from, now);
    if (end === start) return;
    if (start > now) gain.setValueAtTime(from, start);
    gain.linearRampToValueAtTime(to, end);
  }

  /** Does nothing if it is running. Its state may not say so yet if it was suspended just now. */
  private wake(context: SoundContext): void {
    context.resume().catch(() => {});
  }
}

function volumeAt({ from, to, start, end }: Fade, time: number): number {
  if (time >= end) return to;
  return time <= start ? from : from + ((to - from) * (time - start)) / (end - start);
}
