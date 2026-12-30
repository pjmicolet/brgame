import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Music, MUSIC_FADE_MS, type Theme } from '../../src/ui/music.ts';
import type { SoundContext } from '../../src/ui/soundContext.ts';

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
      places: { hospital: () => loadHospital() },
      createContext: () => {
        const context = new FakeContext();
        contexts.push(context);
        return context;
      },
      storage: { getItem: (key) => stored.get(key) ?? null, setItem: (key, value) => void stored.set(key, value) },
    });
    music.setLoudness('full', 'world');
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
    music.setLoudness('full', 'hospital');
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
    music.setLoudness('full', 'world');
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
      music.setLoudness('full', 'hospital');
      await wait(100);
      expect(intros(hospital)).toHaveLength(visit);
      expect(playing(hospital, hospital.currentTime + 1)).toHaveLength(1);
      music.setLoudness('full', 'world');
      await wait(100);
    }
    // Back before the fade is over: the old one is gone by the time the new one starts.
    const [, old, fresh] = intros(hospital);
    expect(old?.stoppedAt).toBeLessThanOrEqual(fresh?.startedAt ?? 0);
    music.setLoudness('full', 'hospital');
    await wait(60_000);
    expect(hospital.state).toBe('running');
  });

  it('goes on after an encounter, without a new intro', async () => {
    const { music, world, hospital } = await outside();
    music.setLoudness('full', 'hospital');
    await wait(3000);
    music.setLoudness('silent', 'hospital');
    await wait(30_000);
    expect([world.state, hospital.state]).toEqual(['suspended', 'suspended']);
    const { currentTime } = hospital;
    music.setLoudness('full', 'hospital');
    expect(hospital).toMatchObject({ state: 'running', currentTime });
    expect(hospital.started).toHaveLength(2);
    expect(hospital.started.every(({ stoppedAt }) => stoppedAt === Infinity)).toBe(true);
  });

  it('keeps the intro for after an encounter on the way in, or for unmuting', async () => {
    const { music, hospital } = await outside();
    music.setLoudness('silent', 'hospital');
    await wait(30_000);
    expect(hospital.started).toHaveLength(0);
    music.toggleMute();
    music.setLoudness('full', 'hospital');
    await wait();
    expect(hospital.started).toHaveLength(0);
    music.toggleMute();
    expect(hospital.started).toHaveLength(2);
    expect(hospital.volume).toBeGreaterThan(0);
  });

  it('starts over for another run that begins inside', async () => {
    const { music, hospital } = await outside();
    music.setLoudness('full', 'hospital');
    await wait(3000);
    music.newVisit();
    music.setLoudness('full', 'hospital');
    expect(intros(hospital)).toHaveLength(2);
    expect(intros(hospital)[0]?.stoppedAt).toBeLessThanOrEqual(intros(hospital)[1]?.startedAt ?? 0);
  });

  it('starts with the intro when the first key is pressed inside', async () => {
    const next = new Music({ load: () => load(), places: { hospital: () => loadHospital() }, createContext: () => (contexts.push(new FakeContext()), contexts.at(-1) as FakeContext), storage: null });
    next.setLoudness('full', 'hospital');
    next.onGesture();
    await wait();
    expect(contexts[0]).toMatchObject({ volume: 0, state: 'suspended' });
    expect(contexts[1]?.started).toHaveLength(2);
  });

  it('does not play a file that comes late, once the player has left', async () => {
    let arrive = () => {};
    loadHospital = () => new Promise((resolve) => (arrive = () => resolve([new ArrayBuffer(INTRO), new ArrayBuffer(MAIN)])));
    const { music, world, hospital } = await outside();
    music.setLoudness('full', 'hospital');
    await wait();
    music.setLoudness('full', 'world');
    arrive();
    await wait();
    expect(hospital).toMatchObject({ state: 'suspended', started: [] });
    expect(world.volume).toBeGreaterThan(0);
  });

  it('leaves the world theme alone if its files are missing, and the other way round', async () => {
    loadHospital = () => Promise.reject(new Error('404'));
    const { music, world, hospital } = await outside();
    music.setLoudness('full', 'hospital');
    await wait();
    music.setLoudness('full', 'world');
    music.onGesture();
    expect(hospital).toMatchObject({ isClosed: true, started: [] });
    expect(world).toMatchObject({ state: 'running', isClosed: false });
    expect(world.volume).toBeGreaterThan(0);

    contexts = [];
    loadHospital = async () => [new ArrayBuffer(INTRO), new ArrayBuffer(MAIN)];
    load = () => Promise.reject(new Error('404'));
    const other = await outside();
    other.music.setLoudness('full', 'hospital');
    expect(other.world.isClosed).toBe(true);
    expect(other.hospital.started).toHaveLength(2);
  });
});

describe('opening music', () => {
  const LOOP = 12;
  let loadOpening: () => Promise<ArrayBuffer>;

  beforeEach(() => {
    loadOpening = async () => new ArrayBuffer(LOOP);
  });

  /** A fresh page with a new run's opening up. The world theme's context comes first. */
  function fresh(): Music {
    const music = new Music({
      load: () => load(),
      places: { hospital: async () => [new ArrayBuffer(11), new ArrayBuffer(43)] },
      loadOpening: () => loadOpening(),
      createContext: () => (contexts.push(new FakeContext()), contexts.at(-1) as FakeContext),
      storage: { getItem: (key) => stored.get(key) ?? null, setItem: (key, value) => void stored.set(key, value) },
    });
    music.newVisit();
    music.setLoudness('full', 'opening');
    return music;
  }
  async function begun() {
    const music = fresh();
    music.onGesture();
    await wait();
    const [world, hospital, opening] = contexts as [FakeContext, FakeContext, FakeContext];
    return { music, world, hospital, opening };
  }

  it('loops alone from the first gesture, however the pages are turned', async () => {
    const { music, world, hospital, opening } = await begun();
    for (let page = 0; page < 4; page++) {
      music.onGesture();
      music.setLoudness('full', 'opening');
      await wait();
    }
    expect(opening.started).toMatchObject([{ loop: true, buffer: { duration: LOOP }, stoppedAt: Infinity }]);
    expect(opening).toMatchObject({ state: 'running' });
    // Not faded in.
    expect(opening.fadedFrom).toBe(opening.volume);
    expect(opening.volume).toBeGreaterThan(0);
    for (const other of [world, hospital]) expect(other).toMatchObject({ state: 'suspended', started: [] });
  });

  it('fades out as the world theme fades in from its beginning', async () => {
    const { music, world, opening } = await begun();
    music.setLoudness('full', 'world');
    expect(opening.volume).toBe(0);
    expect(opening.fadedFrom).toBeGreaterThan(0);
    expect(world).toMatchObject({ state: 'running', started: [{ loop: true }], fadedFrom: 0 });
    expect(world.volume).toBeGreaterThan(0);
    expect(world.started[0]?.startedAt).toBeCloseTo(world.currentTime + 0.05);
    await wait();
    expect(opening.state).toBe('suspended');
    music.onGesture();
    expect(opening.started).toHaveLength(1);
  });

  it('starts over for each new run, while the world theme freezes', async () => {
    const { music, world, opening } = await begun();
    // The last one still up, then after a run that ended.
    for (const before of ['opening', 'ended'] as const) {
      if (before === 'ended') {
        music.setLoudness('full', 'world');
        await wait();
        music.setLoudness('silent', 'world');
        await wait();
      }
      const count = opening.started.length;
      music.newVisit();
      music.setLoudness('full', 'opening');
      await wait();
      expect(opening.started).toHaveLength(count + 1);
      expect(opening.started[count - 1]?.stoppedAt).toBeLessThanOrEqual(opening.started[count]?.startedAt ?? 0);
      expect(opening.state).toBe('running');
    }
    expect(world.state).toBe('suspended');
    const { currentTime } = world;
    await wait(60_000);
    music.setLoudness('full', 'world');
    expect(world).toMatchObject({ state: 'running', currentTime });
    expect(world.started).toHaveLength(1);
  });

  it('is not heard if it was closed before it could start', async () => {
    let arrive = () => {};
    loadOpening = () => new Promise((resolve) => (arrive = () => resolve(new ArrayBuffer(LOOP))));
    const { music, world, opening } = await begun();
    music.setLoudness('full', 'world');
    arrive();
    await wait();
    music.onGesture();
    expect(opening).toMatchObject({ state: 'suspended', started: [] });
    expect(world.volume).toBeGreaterThan(0);

    // And closed before there was any gesture at all.
    contexts = [];
    loadOpening = async () => new ArrayBuffer(LOOP);
    const late = fresh();
    late.setLoudness('full', 'world');
    late.onGesture();
    await wait();
    expect(contexts[2]?.started).toEqual([]);
  });

  it('can be muted and unmuted', async () => {
    stored.set('brgame.music-muted', 'yes');
    const { music, opening } = await begun();
    expect(opening).toMatchObject({ state: 'suspended', started: [] });
    music.toggleMute();
    expect(opening.started).toHaveLength(1);
    music.toggleMute();
    await wait();
    expect(opening).toMatchObject({ state: 'suspended', volume: 0 });
  });

  it('is only silent if its file is missing or broken', async () => {
    loadOpening = () => Promise.reject(new Error('404'));
    const { music, world, opening } = await begun();
    music.onGesture();
    expect(opening).toMatchObject({ isClosed: true, started: [] });
    music.setLoudness('full', 'world');
    expect(world).toMatchObject({ state: 'running', isClosed: false });
    expect(world.volume).toBeGreaterThan(0);
  });
});

describe('a tab in the background', () => {
  const INTRO = 11;
  let arrive: () => void;
  let isLate: boolean;

  beforeEach(() => {
    arrive = () => {};
    isLate = false;
  });

  /** A game with all three tracks, whose contexts are in the order world, hospital, opening. */
  function game(): Music {
    const later = <T>(value: T) => new Promise<T>((resolve) => (isLate ? (arrive = () => resolve(value)) : resolve(value)));
    return new Music({
      load: () => load(),
      places: { hospital: () => later([new ArrayBuffer(INTRO), new ArrayBuffer(43)] as const) },
      loadOpening: async () => new ArrayBuffer(12),
      createContext: () => (contexts.push(new FakeContext()), contexts.at(-1) as FakeContext),
      storage: null,
    });
  }
  async function begun(theme: Theme = 'world') {
    const music = game();
    music.setLoudness('full', theme);
    music.onGesture();
    await wait();
    const [world, hospital, opening] = contexts as [FakeContext, FakeContext, FakeContext];
    return { music, world, hospital, opening };
  }

  it.each(['world', 'hospital', 'opening'] as const)('pauses the %s music and goes on from the same place', async (theme) => {
    const all = await begun(theme);
    const context = all[theme];
    const { volume, started } = context;
    const count = started.length;
    await wait(3000);
    all.music.setHidden(true);
    // Faded away first, so that it does not click.
    expect(context).toMatchObject({ state: 'running', volume: 0, fadedFrom: volume });
    await wait(200);
    expect([all.world.state, all.hospital.state, all.opening.state]).toEqual(['suspended', 'suspended', 'suspended']);
    const { currentTime } = context;
    await wait(60_000);
    all.music.onGesture();
    expect(context).toMatchObject({ state: 'suspended', currentTime });
    all.music.setHidden(false);
    expect(context).toMatchObject({ state: 'running', volume, fadedFrom: 0, currentTime });
    await wait();
    expect(context.state).toBe('running');
    expect(context.started).toHaveLength(count);
    expect(context.started.every(({ stoppedAt }) => stoppedAt === Infinity)).toBe(true);
  });

  it('stays paused while the theme and the loudness change, and then has the new ones', async () => {
    const { music, world, hospital } = await begun();
    const full = world.volume;
    music.setHidden(true);
    await wait();
    music.setLoudness('full', 'hospital');
    await wait();
    expect([world.state, hospital.state]).toEqual(['suspended', 'suspended']);
    expect(hospital.started).toHaveLength(0);
    music.setLoudness('quiet', 'world');
    await wait();
    music.setLoudness('quiet', 'hospital');
    music.setHidden(false);
    expect(hospital).toMatchObject({ state: 'running' });
    expect(hospital.started).toHaveLength(2);
    expect(hospital.volume).toBeGreaterThan(0);
    expect(hospital.volume).toBeLessThan(full);
    await wait();
    expect(world.state).toBe('suspended');
  });

  it('can be muted and unmuted while hidden', async () => {
    const { music, world } = await begun();
    const full = world.volume;
    music.setHidden(true);
    music.toggleMute();
    await wait();
    music.setHidden(false);
    await wait();
    expect(world).toMatchObject({ state: 'suspended', volume: 0 });
    music.setHidden(true);
    music.toggleMute();
    await wait();
    expect(world).toMatchObject({ state: 'suspended', volume: 0 });
    music.setHidden(false);
    expect(world).toMatchObject({ state: 'running', volume: full });
  });

  it('cuts short a fade that was under way', async () => {
    const { music, world, hospital } = await begun();
    music.setLoudness('full', 'hospital');
    await wait(100);
    music.setHidden(true);
    await wait(200);
    expect([world.state, hospital.state]).toEqual(['suspended', 'suspended']);
  });

  it('does not pause when the tab is back before the fade is over', async () => {
    const { music, world } = await begun();
    music.setHidden(true);
    await wait(40);
    music.setHidden(false);
    await wait();
    expect(world.state).toBe('running');
    expect(world.volume).toBeGreaterThan(0);
  });

  it('does not start a track that is decoded while hidden', async () => {
    isLate = true;
    const { music, hospital } = await begun('hospital');
    music.setHidden(true);
    arrive();
    await wait();
    expect(hospital).toMatchObject({ state: 'suspended', started: [] });
    music.setHidden(false);
    expect(hospital).toMatchObject({ state: 'running' });
    expect(hospital.started).toHaveLength(2);
  });

  it('is silent on a page that opens hidden, until it is looked at', async () => {
    const music = game();
    music.setHidden(true);
    music.setLoudness('full', 'opening');
    music.onGesture();
    await wait();
    for (const context of contexts) expect(context).toMatchObject({ state: 'suspended', started: [] });
    music.setHidden(false);
    expect(contexts[2]).toMatchObject({ state: 'running', started: [{ loop: true }] });
  });
});

describe('ambush music', () => {
  const LOOP = 29;

  /** A game out on the island. The contexts are in the order world, hospital, ambush. */
  async function outside() {
    const music = new Music({
      load: () => load(),
      places: { hospital: async () => [new ArrayBuffer(11), new ArrayBuffer(43)] },
      loadAmbush: async () => new ArrayBuffer(LOOP),
      createContext: () => (contexts.push(new FakeContext()), contexts.at(-1) as FakeContext),
      storage: { getItem: (key) => stored.get(key) ?? null, setItem: (key, value) => void stored.set(key, value) },
    });
    music.setLoudness('full', 'world');
    music.onGesture();
    await wait();
    const [world, hospital, ambush] = contexts as [FakeContext, FakeContext, FakeContext];
    return { music, world, hospital, ambush };
  }

  it('is silent until there is one, then loops at full volume from the first note', async () => {
    const { music, world, ambush } = await outside();
    expect(ambush).toMatchObject({ state: 'suspended', started: [] });
    music.setLoudness('silent', 'world');
    music.setLoudness('full', 'ambush');
    expect(ambush.started).toMatchObject([{ loop: true, buffer: { duration: LOOP } }]);
    expect(ambush.fadedFrom).toBe(ambush.volume);
    expect(ambush.volume).toBeGreaterThan(0);
    expect(world.volume).toBe(0);
  });

  it('fades out afterwards, and starts over for the next, while the world theme goes on', async () => {
    const { music, world, ambush } = await outside();
    music.setLoudness('full', 'ambush');
    await wait();
    const { currentTime } = world;
    await wait(60_000);
    music.setLoudness('full', 'world');
    expect(ambush.volume).toBe(0);
    expect(ambush.fadedFrom).toBeGreaterThan(0);
    expect(world).toMatchObject({ state: 'running', currentTime });
    expect(world.started).toHaveLength(1);
    await wait();
    expect(ambush.state).toBe('suspended');
    music.setLoudness('full', 'ambush');
    expect(ambush.started).toHaveLength(2);
    expect(ambush.started[0]?.stoppedAt).toBeLessThanOrEqual(ambush.started[1]?.startedAt ?? 0);
  });

  it('interrupts the hospital music, which goes on afterwards without a new intro', async () => {
    const { music, hospital, ambush } = await outside();
    music.setLoudness('full', 'hospital');
    await wait(3000);
    music.setLoudness('silent', 'hospital');
    music.setLoudness('full', 'ambush');
    await wait(30_000);
    expect(hospital.state).toBe('suspended');
    const { currentTime } = hospital;
    music.setLoudness('full', 'hospital');
    expect(hospital).toMatchObject({ state: 'running', currentTime });
    expect(hospital.started).toHaveLength(2);
    expect(hospital.started.every(({ stoppedAt }) => stoppedAt === Infinity)).toBe(true);
    expect(ambush.volume).toBe(0);
  });

  it('ends a visit to the hospital if the player is outside once it is over', async () => {
    const { music, hospital } = await outside();
    music.setLoudness('full', 'hospital');
    await wait();
    music.setLoudness('full', 'ambush');
    await wait();
    music.setLoudness('full', 'world');
    await wait();
    music.setLoudness('full', 'hospital');
    expect(hospital.started).toHaveLength(4);
  });

  it('can be muted, pauses in a hidden tab, and starts over for another run', async () => {
    const { music, ambush } = await outside();
    music.toggleMute();
    music.setLoudness('full', 'ambush');
    await wait();
    expect(ambush.started).toHaveLength(0);
    music.toggleMute();
    expect(ambush.started).toHaveLength(1);
    music.setHidden(true);
    await wait();
    expect(ambush.state).toBe('suspended');
    music.setHidden(false);
    expect(ambush).toMatchObject({ state: 'running' });
    expect(ambush.started).toHaveLength(1);
    music.newVisit();
    music.setLoudness('full', 'ambush');
    expect(ambush.started).toHaveLength(2);
  });
});
