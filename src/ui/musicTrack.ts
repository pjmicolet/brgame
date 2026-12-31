import type { BufferSource, Gain, Recording, SoundContext } from './soundContext.ts';

/** Time to go from one loudness to another. */
export const MUSIC_FADE_MS = 700;
/** Time after a fade before everything stops, for what is already on its way to the speakers. */
const SETTLE_MS = 50;
/** Time to get an old copy out of the way, when the player is back before it has faded. */
const CUT_MS = 80;
/** How far ahead a recording is started, so that the next one can follow it to the sample. */
const LEAD_S = 0.05;

interface Fade {
  from: number;
  to: number;
  /** In seconds on the clock of the context, which stands still while that is suspended. */
  start: number;
  end: number;
}

/** A volume, and where it is heading. */
interface Fader {
  gain: Gain;
  fade: Fade;
}

/** One time through a track, from its beginning. */
interface Voice extends Fader {
  sources: BufferSource[];
  /** A volume for each recording of a layered track, and none for any other. */
  layers: Fader[];
}

/**
 * Recordings in a context of their own. They are played one after the other, the last of them over and over. Those
 * of a layered track are all played over and over together, from the same moment, and one of them is heard.
 */
export class Track {
  private readonly files: Promise<readonly ArrayBuffer[] | null>;
  private readonly createContext: () => SoundContext;
  /** The volume that things call for now. */
  private readonly target: () => number;
  private readonly isSudden: boolean;
  private readonly isLayered: boolean;
  /** Which of the layers is to be heard. */
  private layer = 0;
  private context: SoundContext | null = null;
  /** Null until they are decoded. */
  private parts: Recording[] | null = null;
  private hasFailed = false;
  private voice: Voice | null = null;
  /** The last one to be ended, which may still be fading. */
  private leaving: Voice | null = null;
  private suspending: ReturnType<typeof setTimeout> | undefined;

  constructor(files: Promise<readonly ArrayBuffer[]>, createContext: () => SoundContext, target: () => number, isSudden: boolean, isLayered: boolean) {
    // Fetched ahead of the first key, and caught here, since an error nobody catches counts as a crash.
    this.files = files.catch(() => null);
    this.createContext = createContext;
    this.target = target;
    this.isSudden = isSudden;
    this.isLayered = isLayered;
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

  /** Go over to another layer, at the same point in the tune. */
  mix(layer: number, duration: number): void {
    this.layer = layer;
    const { context, voice } = this;
    if (!context || !voice) return;
    voice.layers.forEach((one, index) => this.ramp(one, index === layer ? 1 : 0, duration, context.currentTime));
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
    const output = fader(context, context.destination, volume, 0, start);
    /** A layer is all the way up or all the way down. */
    const levelOf = (index: number) => (index === this.layer ? 1 : 0);
    const layers = this.isLayered ? parts.map((_, index) => fader(context, output.gain, levelOf(index), levelOf(index), start)) : [];
    let at = start;
    const sources = parts.map((part, index) => {
      const source = context.createBufferSource();
      source.buffer = part;
      source.loop = this.isLayered || index === parts.length - 1;
      source.connect(layers[index]?.gain ?? output.gain);
      // Set ahead on the clock of the context, so that there is no gap and no overlap.
      source.start(at);
      if (!this.isLayered) at += part.duration;
      return source;
    });
    return { ...output, sources, layers };
  }

  private drop(voice: Voice, duration: number, now: number): void {
    this.ramp(voice, 0, duration, now);
    // Stopped by then even if it had yet to start, so that it is never in the way of the next.
    const at = Math.min(voice.fade.end, now + duration / 1000);
    for (const source of voice.sources) source.stop(at);
  }

  private ramp(fader: Fader, to: number, duration: number, now: number): void {
    const { gain } = fader.gain;
    // Worked out here, because not every browser says where a fade has got to.
    const from = volumeAt(fader.fade, now);
    // One that has yet to start does not fade before it does.
    const start = Math.max(now, fader.fade.start);
    const end = start + (from === to ? 0 : duration / 1000);
    fader.fade = { from, to, start, end };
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

/** A new volume, at `initial` until it is first faded, which is to be `volume` by `start`. */
function fader(context: SoundContext, to: object, volume: number, initial: number, start: number): Fader {
  const gain = context.createGain();
  gain.gain.value = initial;
  gain.connect(to);
  return { gain, fade: { from: volume, to: volume, start, end: start } };
}

function volumeAt({ from, to, start, end }: Fade, time: number): number {
  if (time >= end) return to;
  return time <= start ? from : from + ((to - from) * (time - start)) / (end - start);
}
