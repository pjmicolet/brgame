import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Music, MUSIC_FADE_MS, type SoundContext } from '../../src/ui/music.ts';

interface FakeSource {
  loop: boolean;
  buffer: object | null;
  /** On the clock of the context. */
  startedAt: number;
  stoppedAt: number;
  connect(): void;
  start(when?: number): void;
  stop(when?: number): void;
}

/** Just enough of the browser's sound to see what is asked of it. Its clock follows the fake timers. */
class FakeContext implements SoundContext {
  state = 'running';
  destination = {};
  started: FakeSource[] = [];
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
    const source: FakeSource = {
      loop: false,
      buffer: null,
      startedAt: 0,
      stoppedAt: Infinity,
      connect: () => {},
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

describe('hospital music', () => {
  const INTRO = 11;
  const MAIN = 43;
  let loadHospital: () => Promise<readonly [ArrayBuffer, ArrayBuffer]>;

  beforeEach(() => {
    loadHospital = async () => [new ArrayBuffer(INTRO), new ArrayBuffer(MAIN)];
  });

  /** A game out on the island, with its music going. The world theme's context comes first. */
  async function outside() {
    const music = new Music({
      load: () => load(),
      loadHospital: () => loadHospital(),
      createContext: () => {
        const context = new FakeContext();
        contexts.push(context);
        return context;
      },
      storage: { getItem: (key) => stored.get(key) ?? null, setItem: (key, value) => void stored.set(key, value) },
    });
    music.setLoudness('full', false);
    music.onGesture();
    await wait();
    const [world, hospital] = contexts as [FakeContext, FakeContext];
    return { music, world, hospital };
  }
  const intros = ({ started }: FakeContext) => started.filter(({ loop }) => !loop);
  const playing = (context: FakeContext, time: number) => intros(context).filter(({ stoppedAt }) => stoppedAt > time);

  it('is not started outside', async () => {
    const { world, hospital } = await outside();
    expect(world).toMatchObject({ state: 'running', started: [{ loop: true }] });
    expect(hospital).toMatchObject({ state: 'suspended', started: [] });
  });

  it('plays the intro and then loops the main part, without a gap, while the world theme freezes', async () => {
    const { music, world, hospital } = await outside();
    music.setLoudness('full', true);
    const [intro, main] = hospital.started;
    expect(intro).toMatchObject({ loop: false, buffer: { duration: INTRO } });
    expect(main).toMatchObject({ loop: true, buffer: { duration: MAIN } });
    expect(main?.startedAt).toBe((intro?.startedAt ?? 0) + INTRO);
    expect(hospital.volume).toBeGreaterThan(0);
    expect(world.volume).toBe(0);
    await wait();
    expect([world.state, hospital.state]).toEqual(['suspended', 'running']);
    const { currentTime } = world;
    await wait(60_000);
    music.onGesture();
    expect(hospital.started).toHaveLength(2);
    music.setLoudness('full', false);
    expect(world).toMatchObject({ state: 'running', currentTime });
    expect(world.started).toHaveLength(1);
    expect(world.volume).toBeGreaterThan(0);
    expect(hospital.volume).toBe(0);
    await wait();
    expect(hospital.state).toBe('suspended');
  });

  it('starts over on each entry, and never has two copies', async () => {
    const { music, hospital } = await outside();
    for (let visit = 1; visit <= 3; visit++) {
      music.setLoudness('full', true);
      await wait(100);
      expect(intros(hospital)).toHaveLength(visit);
      expect(playing(hospital, hospital.currentTime + 1)).toHaveLength(1);
      music.setLoudness('full', false);
      await wait(100);
    }
    // Back before the fade is over: the old one is gone by the time the new one starts.
    const [, old, fresh] = intros(hospital);
    expect(old?.stoppedAt).toBeLessThanOrEqual(fresh?.startedAt ?? 0);
    music.setLoudness('full', true);
    await wait(60_000);
    expect(hospital.state).toBe('running');
  });

  it('goes on after an encounter, without a new intro', async () => {
    const { music, world, hospital } = await outside();
    music.setLoudness('full', true);
    await wait(3000);
    music.setLoudness('silent', true);
    await wait(30_000);
    expect([world.state, hospital.state]).toEqual(['suspended', 'suspended']);
    const { currentTime } = hospital;
    music.setLoudness('full', true);
    expect(hospital).toMatchObject({ state: 'running', currentTime });
    expect(hospital.started).toHaveLength(2);
    expect(hospital.started.every(({ stoppedAt }) => stoppedAt === Infinity)).toBe(true);
  });

  it('keeps the intro for after an encounter on the way in, or for unmuting', async () => {
    const { music, hospital } = await outside();
    music.setLoudness('silent', true);
    await wait(30_000);
    expect(hospital.started).toHaveLength(0);
    music.toggleMute();
    music.setLoudness('full', true);
    await wait();
    expect(hospital.started).toHaveLength(0);
    music.toggleMute();
    expect(hospital.started).toHaveLength(2);
    expect(hospital.volume).toBeGreaterThan(0);
  });

  it('starts over for another run that begins inside', async () => {
    const { music, hospital } = await outside();
    music.setLoudness('full', true);
    await wait(3000);
    music.newVisit();
    music.setLoudness('full', true);
    expect(intros(hospital)).toHaveLength(2);
    expect(intros(hospital)[0]?.stoppedAt).toBeLessThanOrEqual(intros(hospital)[1]?.startedAt ?? 0);
  });

  it('starts with the intro when the first key is pressed inside', async () => {
    const next = new Music({ load: () => load(), loadHospital: () => loadHospital(), createContext: () => (contexts.push(new FakeContext()), contexts.at(-1) as FakeContext), storage: null });
    next.setLoudness('full', true);
    next.onGesture();
    await wait();
    expect(contexts[0]).toMatchObject({ volume: 0, state: 'suspended' });
    expect(contexts[1]?.started).toHaveLength(2);
  });

  it('does not play a file that comes late, once the player has left', async () => {
    let arrive = () => {};
    loadHospital = () => new Promise((resolve) => (arrive = () => resolve([new ArrayBuffer(INTRO), new ArrayBuffer(MAIN)])));
    const { music, world, hospital } = await outside();
    music.setLoudness('full', true);
    await wait();
    music.setLoudness('full', false);
    arrive();
    await wait();
    expect(hospital).toMatchObject({ state: 'suspended', started: [] });
    expect(world.volume).toBeGreaterThan(0);
  });

  it('leaves the world theme alone if its files are missing, and the other way round', async () => {
    loadHospital = () => Promise.reject(new Error('404'));
    const { music, world, hospital } = await outside();
    music.setLoudness('full', true);
    await wait();
    music.setLoudness('full', false);
    music.onGesture();
    expect(hospital).toMatchObject({ isClosed: true, started: [] });
    expect(world).toMatchObject({ state: 'running', isClosed: false });
    expect(world.volume).toBeGreaterThan(0);

    contexts = [];
    loadHospital = async () => [new ArrayBuffer(INTRO), new ArrayBuffer(MAIN)];
    load = () => Promise.reject(new Error('404'));
    const other = await outside();
    other.music.setLoudness('full', true);
    expect(other.world.isClosed).toBe(true);
    expect(other.hospital.started).toHaveLength(2);
  });
});
