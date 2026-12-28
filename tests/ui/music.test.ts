import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Music, MUSIC_FADE_MS, type SoundContext } from '../../src/ui/music.ts';

/** Just enough of the browser's sound to see what is asked of it. Its clock follows the fake timers. */
class FakeContext implements SoundContext {
  state = 'running';
  destination = {};
  started: { loop: boolean }[] = [];
  /** The volume at the end of the last fade, and where that fade began. */
  volume = 0;
  fadedFrom = 0;
  isClosed = false;
  isBroken = false;
  private ran = 0;
  private since = Date.now();

  get currentTime(): number {
    return (this.ran + (this.state === 'running' ? Date.now() - this.since : 0)) / 1000;
  }
  createGain() {
    const gain = {
      value: 1,
      cancelScheduledValues: () => {},
      setValueAtTime: (value: number) => (this.fadedFrom = this.volume = value),
      linearRampToValueAtTime: (value: number) => (this.volume = value),
    };
    return { gain, connect: () => {} };
  }
  createBufferSource() {
    const source = { loop: false, buffer: null, connect: () => {}, start: () => this.started.push(source) };
    return source;
  }
  decodeAudioData = async () => {
    if (this.isBroken) throw new Error('Cannot decode');
    return {};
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

let contexts: FakeContext[];
let stored: Map<string, string>;
let load: () => Promise<ArrayBuffer>;
let isBroken: boolean;

function open(): Music {
  return new Music({
    load: () => load(),
    createContext: () => {
      const context = new FakeContext();
      context.isBroken = isBroken;
      contexts.push(context);
      return context;
    },
    storage: { getItem: (key) => stored.get(key) ?? null, setItem: (key, value) => void stored.set(key, value) },
  });
}

const wait = (ms = MUSIC_FADE_MS + 100) => vi.advanceTimersByTimeAsync(ms);
const only = (): FakeContext => {
  expect(contexts).toHaveLength(1);
  return contexts[0] as FakeContext;
};

async function playing(): Promise<Music> {
  const music = open();
  music.setLoudness('full');
  music.onGesture();
  await wait();
  return music;
}

beforeEach(() => {
  vi.useFakeTimers();
  contexts = [];
  stored = new Map();
  isBroken = false;
  load = async () => new ArrayBuffer(8);
});
afterEach(() => {
  vi.useRealTimers();
});

describe('music', () => {
  it('waits for a key or click, and then plays one loop however many follow', async () => {
    const music = open();
    music.setLoudness('full');
    await wait();
    expect(contexts).toHaveLength(0);
    for (let i = 0; i < 5; i++) music.onGesture();
    await wait();
    music.onGesture();
    expect(only().started).toHaveLength(1);
    expect(only().started[0]?.loop).toBe(true);
    expect(only().volume).toBeGreaterThan(0);
  });

  it('is quieter in a place', async () => {
    const music = await playing();
    const full = only().volume;
    music.setLoudness('quiet');
    expect(only().volume).toBeGreaterThan(0);
    expect(only().volume).toBeLessThan(full);
  });

  it('stands still while silent, and goes on from there', async () => {
    const music = await playing();
    const full = only().volume;
    music.setLoudness('silent');
    expect(only()).toMatchObject({ volume: 0, state: 'running' });
    await wait();
    expect(only().state).toBe('suspended');
    const { currentTime } = only();
    await wait(60_000);
    music.onGesture();
    expect(only()).toMatchObject({ state: 'suspended', currentTime });
    music.setLoudness('full');
    expect(only()).toMatchObject({ volume: full, state: 'running', currentTime });
    await wait();
    expect(only().state).toBe('running');
    expect(only().started).toHaveLength(1);
  });

  it('turns round in the middle of a fade without a jump', async () => {
    const music = await playing();
    const full = only().volume;
    music.setLoudness('silent');
    await wait(MUSIC_FADE_MS / 2);
    music.setLoudness('full');
    expect(only().fadedFrom).toBeCloseTo(full / 2, 2);
    await wait();
    expect(only()).toMatchObject({ volume: full, state: 'running' });
  });

  it('remembers being muted', async () => {
    const music = await playing();
    music.toggleMute();
    expect(only().volume).toBe(0);
    music.setLoudness('quiet');
    expect(only().volume).toBe(0);

    contexts = [];
    const next = await playing();
    expect(next.isMuted).toBe(true);
    expect(only()).toMatchObject({ volume: 0, state: 'suspended' });
    next.toggleMute();
    expect(only().volume).toBeGreaterThan(0);
    expect(open().isMuted).toBe(false);
  });

  it('does without a file that is missing or broken', async () => {
    load = () => Promise.reject(new Error('404'));
    const missing = await playing();
    missing.toggleMute();
    missing.onGesture();
    expect(only()).toMatchObject({ isClosed: true, started: [] });

    contexts = [];
    load = async () => new ArrayBuffer(8);
    isBroken = true;
    stored.clear();
    const broken = await playing();
    broken.setLoudness('quiet');
    broken.onGesture();
    expect(only()).toMatchObject({ isClosed: true, started: [] });
  });
});
