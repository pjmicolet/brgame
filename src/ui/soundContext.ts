/** The part of `AudioContext` that is used here. */
export interface SoundContext {
  readonly currentTime: number;
  readonly destination: object;
  createGain(): Gain;
  createBufferSource(): BufferSource;
  decodeAudioData(file: ArrayBuffer): Promise<Recording>;
  resume(): Promise<void>;
  suspend(): Promise<void>;
  close(): Promise<void>;
}

export interface Recording {
  /** In seconds. */
  readonly duration: number;
}

export interface BufferSource {
  buffer: object | null;
  loop: boolean;
  connect(to: object): unknown;
  start(when?: number): void;
  stop(when?: number): void;
}

export interface Gain {
  readonly gain: {
    value: number;
    cancelScheduledValues(time: number): unknown;
    setValueAtTime(value: number, time: number): unknown;
    linearRampToValueAtTime(value: number, time: number): unknown;
  };
  connect(to: object): unknown;
}
