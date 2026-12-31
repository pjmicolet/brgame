import type { SoundContext } from '../../src/ui/soundContext.ts';

export interface FakeSource {
  loop: boolean;
  buffer: object | null;
  /** What it was connected to. */
  output: FakeGain | null;
  /** On the clock of the context. */
  startedAt: number;
  stoppedAt: number;
  connect(to: object): void;
  start(when?: number): void;
  stop(when?: number): void;
}

/** A volume: its own value is that at the end of the last fade. */
export interface FakeGain {
  gain: {
    value: number;
    /** Where the last fade began, and how long it takes. */
    fadedFrom: number;
    lasts: number;
    cancelScheduledValues(time: number): void;
    setValueAtTime(value: number, time: number): void;
    linearRampToValueAtTime(value: number, time: number): void;
  };
  output: object | null;
  connect(to: object): void;
}

/** Just enough of the browser's sound to see what is asked of it. Its clock follows the fake timers. */
export class FakeContext implements SoundContext {
  state = 'running';
  destination = {};
  started: FakeSource[] = [];
  /** The same for whatever goes straight to the speakers: the volume at the end of the last fade, and where that began. */
  volume = 0;
  fadedFrom = 0;
  isClosed = false;
  isBroken = false;
  private ran = 0;
  private since = Date.now();

  get currentTime(): number {
    return (this.ran + (this.state === 'running' ? Date.now() - this.since : 0)) / 1000;
  }
  createGain(): FakeGain {
    let since = 0;
    const isOut = () => made.output === this.destination;
    const made: FakeGain = {
      output: null,
      connect: (to) => (made.output = to),
      gain: {
        value: 1,
        fadedFrom: 0,
        lasts: 0,
        cancelScheduledValues: () => {},
        setValueAtTime: (value, time) => {
          since = time;
          made.gain.value = made.gain.fadedFrom = value;
          made.gain.lasts = 0;
          if (isOut()) this.fadedFrom = this.volume = value;
        },
        linearRampToValueAtTime: (value, time) => {
          made.gain.value = value;
          made.gain.lasts = time - since;
          if (isOut()) this.volume = value;
        },
      },
    };
    return made;
  }
  createBufferSource() {
    const source: FakeSource = {
      loop: false,
      buffer: null,
      output: null,
      startedAt: 0,
      stoppedAt: Infinity,
      connect: (to) => (source.output = to as FakeGain),
      start: (when = this.currentTime) => {
        source.startedAt = when;
        this.started.push(source);
      },
      stop: (when = this.currentTime) => (source.stoppedAt = when),
    };
    return source;
  }
  /** A recording lasts as many seconds as its file has bytes. */
  decodeAudioData = async (file: ArrayBuffer) => {
    if (this.isBroken) throw new Error('Cannot decode');
    return { duration: file.byteLength };
  };
  suspend = async () => {
    this.ran = this.currentTime * 1000;
    this.state = 'suspended';
  };
  resume = async () => {
    if (this.state === 'suspended') this.since = Date.now();
    this.state = 'running';
  };
  close = async () => {
    this.isClosed = true;
  };
}
