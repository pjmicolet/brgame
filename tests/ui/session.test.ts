import { afterEach, describe, expect, it, vi } from 'vitest';
import { parseReplay, playReplay, type Action, type Build, type Replay } from '../../src/sim/index.ts';
import { readBuild, settleBuild, versionLine, writeBuild } from '../../src/ui/buildText.ts';
import { NO_NOTES, putNote } from '../../src/ui/notes.ts';
import { Recorder, RecordingStore, type StorageLike } from '../../src/ui/recorder.ts';
import { readRunUi } from '../../src/ui/runUi.ts';
import { matchesAddress } from '../../src/ui/seed.ts';
import { Session, type PlayedStep, type Resumed } from '../../src/ui/session.ts';

const COMMIT = 'a'.repeat(40);
const BUILD: Build = { commit: COMMIT, isDirty: false };
const LATER: Build = { commit: 'b'.repeat(40), isDirty: true };
const VIEW = { screen: 'map', menu: null, facing: 'south', pointedAt: null, message: '', isBusy: false } as const;

/** Storage with room for a number of characters. */
class FakeStorage implements StorageLike {
  private readonly entries = new Map<string, string>();
  room: number;
  constructor(room = Infinity) {
    this.room = room;
  }
  get length() {
    return this.entries.size;
  }
  key(index: number) {
    return [...this.entries.keys()][index] ?? null;
  }
  getItem(key: string) {
    return this.entries.get(key) ?? null;
  }
  setItem(key: string, value: string) {
    let used = value.length;
    for (const [other, text] of this.entries) if (other !== key) used += text.length;
    if (used > this.room) throw new Error('QuotaExceededError');
    this.entries.set(key, value);
  }
  removeItem(key: string) {
    this.entries.delete(key);
  }
}

const id = (n: number) => `0000000${n}-0000`;

function start(storage: StorageLike | null = new FakeStorage(), n = 1) {
  const store = storage && new RecordingStore(storage);
  const recorder = new Recorder(store, null);
  return { store, recorder, session: new Session(BUILD, 3, { contestants: 2 }, recorder, id(n)) };
}

function resume(old: Replay, recorder: Recorder): { resumed: Resumed; steps: PlayedStep[] } {
  const playing = Session.resume(LATER, old, recorder);
  const steps: PlayedStep[] = [];
  for (;;) {
    const next = playing.next();
    if (next.done) return { resumed: next.value, steps };
    steps.push(next.value);
  }
}

const ACTIONS: Action[] = [{ type: 'scan' }, { type: 'rest' }, { type: 'eat' }];

afterEach(() => {
  vi.useRealTimers();
});

describe('a session', () => {
  it('saves every accepted action, and nothing before the first', () => {
    const { store, session } = start();
    expect(store?.list()).toEqual([]);
    session.act({ type: 'leave' });
    expect(store?.list()).toEqual([]);
    ACTIONS.forEach((action, i) => {
      expect(session.act(action).ok).toBe(true);
      expect(store?.list()[0]?.replay.actions).toEqual(ACTIONS.slice(0, i + 1));
    });
    const replay = store?.list()[0]?.replay as Replay;
    expect(replay.build).toEqual(BUILD);
    const played = playReplay(replay);
    expect(played.divergence).toBeNull();
    expect(played.state).toEqual(session.state);
  });

  it('flags the moment on screen, which during a fade is the one before', () => {
    const { session, store } = start();
    expect(session.flag(session.state, 'at the start', VIEW)).toBe('flag-1');
    const before = session.state;
    session.act({ type: 'rest' });
    expect(session.flag(before, '', { ...VIEW, isBusy: true })).toBe('flag-2');
    expect(session.flag(session.state, 'this looks wrong', VIEW)).toBe('flag-3');
    const { replay, ui } = store?.list()[0] ?? {};
    expect(replay?.flags).toEqual([
      { at: 0, name: 'flag-1', comment: 'at the start' },
      { at: 0, name: 'flag-2', comment: '' },
      { at: 1, name: 'flag-3', comment: 'this looks wrong' },
    ]);
    expect(ui?.flags.map(({ name, isBusy }) => [name, isBusy])).toEqual([
      ['flag-1', false],
      ['flag-2', true],
      ['flag-3', false],
    ]);
  });

  it('goes on after a reload with the same state, flags and notes, checked against the new build', () => {
    const { session, store, recorder } = start();
    session.act({ type: 'scan' });
    const place = { x: 1, y: 2 };
    const note = { source: 'player', place, icon: 'food', text: 'here', seenAt: 5 } as const;
    session.keepNotes(putNote(NO_NOTES, note));
    session.act({ type: 'rest' });
    session.flag(session.state, 'x', VIEW);

    const saved = store?.list()[0]?.replay as Replay;
    const { resumed, steps } = resume(saved, recorder);
    if (!resumed.ok) throw new Error('diverged');
    expect(steps.map(({ action }) => action)).toEqual(saved.actions);
    expect(resumed.session.state).toEqual(session.state);
    expect(resumed.session.notes).toEqual([note]);
    expect(resumed.session.replay).toEqual({ ...saved, build: LATER });

    resumed.session.act({ type: 'eat' });
    expect(resumed.session.flag(resumed.session.state, '', VIEW)).toBe('flag-2');
    expect(store?.list()).toHaveLength(1);
    expect(playReplay(store?.list()[0]?.replay as Replay).divergence).toBeNull();
  });

  it('stops where a recording no longer plays back the same, and leaves it alone', () => {
    const { session, store, recorder } = start();
    for (const action of ACTIONS) session.act(action);
    const saved = store?.list()[0]?.replay as Replay;
    const kept = JSON.stringify(store?.list());

    const changed = saved.fingerprints.map((print) => (print.at === 2 ? { ...print, value: 'other' } : print));
    expect(resume({ ...saved, fingerprints: changed }, recorder).resumed).toEqual({ ok: false, matched: 1 });
    const unknown = [saved.actions[0], { type: 'no-longer-known' }] as unknown as Action[];
    expect(resume({ ...saved, actions: unknown }, recorder).resumed).toEqual({ ok: false, matched: 1 });
    expect(JSON.stringify(store?.list())).toBe(kept);
  });
});

describe('saving', () => {
  it('warns once and never throws when nothing can be saved', () => {
    for (const storage of [null, new FakeStorage(10)]) {
      const { recorder, session } = start(storage);
      const onFailure = vi.fn();
      recorder.onFailure = onFailure;
      for (const action of ACTIONS) expect(session.act(action).ok).toBe(true);
      expect(onFailure).toHaveBeenCalledTimes(1);
      expect(session.replay.actions).toEqual(ACTIONS);
    }
  });

  it('makes room by dropping finished runs, oldest first, but never an open one', () => {
    const storage = new FakeStorage();
    const store = new RecordingStore(storage);
    const { session } = start(storage, 1);
    session.act({ type: 'rest' });
    const { replay } = session;
    const entry = (n: number, isOpen: boolean) =>
      JSON.stringify({ ...replay, ui: { ...(replay.ui as object), id: id(n), savedAt: n, isOpen } });
    store.save(id(1), entry(1, true));
    store.save(id(2), entry(2, false));
    store.save(id(3), entry(3, false));
    const ids = () => store.list().map(({ ui }) => ui.id);
    storage.room = entry(1, true).length * 3 + 20;
    store.save(id(4), entry(4, true));
    expect(ids()).toEqual([id(4), id(3), id(1)]);
    store.save(id(5), entry(5, true));
    expect(ids()).toEqual([id(5), id(4), id(1)]);
    expect(() => store.save(id(6), entry(6, true))).toThrow();
    expect(ids()).toEqual([id(5), id(4), id(1)]);
  });

  it('sends one version at a time, skipping any that are out of date', async () => {
    vi.useFakeTimers();
    const sent: number[] = [];
    const send = async (json: string) => {
      sent.push((JSON.parse(json) as Replay).actions.length);
    };
    const recorder = new Recorder(new RecordingStore(new FakeStorage()), send);
    const session = new Session(BUILD, 3, { contestants: 2 }, recorder, id(1));
    for (const action of ACTIONS) session.act(action);
    await vi.advanceTimersByTimeAsync(5000);
    expect(sent).toEqual([1, 3]);
  });

  it('keeps a run of another version that it cannot read, to be saved as it is', () => {
    const storage = new FakeStorage();
    const { session } = start(storage);
    session.act({ type: 'scan' });
    const old = { ...session.replay, format: 2 };
    storage.setItem('brgame.replay.' + id(1), JSON.stringify(old));
    const [found] = new RecordingStore(storage).list();
    expect(found?.isUnreadable).toBe(true);
    expect(found?.replay).toEqual(old);
  });

  it('ignores entries it cannot read, without deleting them', () => {
    const storage = new FakeStorage();
    storage.setItem('brgame.replay.x', '{"format":99}');
    storage.setItem('something-else', 'hello');
    const { store, session } = start(storage);
    session.act({ type: 'rest' });
    expect(store?.list()).toHaveLength(1);
    expect(storage.length).toBe(3);
  });
});

describe('what the UI keeps', () => {
  it('survives being written and read, and is refused when it is not sound', () => {
    const { session } = start();
    session.flag(session.state, '', VIEW);
    const parsed = parseReplay(JSON.stringify(session.replay));
    const ui = parsed.ok ? (parsed.replay.ui as object) : {};
    expect(readRunUi(ui)).toEqual(session.replay.ui);
    for (const bad of [
      null,
      { ...ui, version: 2 },
      { ...ui, id: '../../x' },
      { ...ui, startedAt: 'now' },
      { ...ui, notes: [{ at: 0, notes: [{ source: 'player', place: {} }] }] },
    ]) {
      expect(readRunUi(bad)).toBeNull();
    }
  });

  it('keeps a scenario like any run, but never offers to go on with it', () => {
    const { store, recorder, session } = start();
    session.act({ type: 'rest' });
    const trial = new Session(BUILD, 3, { scenario: 'night' }, recorder, id(2));
    expect(trial.canResume).toBe(false);
    trial.act({ type: 'rest' });
    const kept = store?.list() ?? [];
    expect(kept.filter(({ ui }) => ui.isOpen).map(({ ui }) => ui.id)).toEqual([id(1)]);
    const { replay } = kept.find(({ ui }) => ui.id === id(2)) ?? {};
    expect(replay?.options).toEqual({ scenario: 'night' });
    expect(playReplay(replay as Replay).divergence).toBeNull();
  });

  it('matches a recording with the address of the page', () => {
    const run = { seed: 5, options: { contestants: 2 } };
    expect(matchesAddress('?seed=5&contestants=2', run)).toBe(true);
    expect(matchesAddress('?contestants=2', run)).toBe(true);
    expect(matchesAddress('?seed=6&contestants=2', run)).toBe(false);
    expect(matchesAddress('?seed=5', run)).toBe(false);
    expect(matchesAddress('', { seed: 5, options: {} })).toBe(true);
  });
});

describe('the build', () => {
  it('is shown to players with the short commit', () => {
    expect(versionLine('0.1.0', BUILD)).toBe('Alpha 0.1.0, aaaaaaa');
    expect(versionLine('0.1.0', LATER)).toBe('Alpha 0.1.0, bbbbbbb+');
    expect(versionLine('0.1.0', readBuild(null))).toBe('Alpha 0.1.0');
  });

  it('is certain only if it was clean and the same before and after loading', () => {
    expect(readBuild(writeBuild(BUILD))).toEqual(BUILD);
    expect(readBuild(writeBuild(LATER))).toEqual(LATER);
    for (const text of [undefined, null, '', 'nonsense', '<!doctype html>', 'unknown clean']) {
      expect(readBuild(text)).toEqual({ commit: 'unknown', isDirty: true });
    }
    expect(settleBuild(BUILD, BUILD)).toEqual(BUILD);
    expect(settleBuild(BUILD, { ...BUILD, isDirty: true })).toEqual({ commit: COMMIT, isDirty: true });
    expect(settleBuild(BUILD, { ...LATER, isDirty: false })).toEqual({ commit: COMMIT, isDirty: true });
  });
});
