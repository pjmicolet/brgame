import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createGame, step, type Action, type ContestantEvent, type EncounterMood, type ScenarioId } from '../../src/sim/index.ts';
import { facingAfter, moodTold, type Facing } from '../../src/ui/encounterMusic.ts';
import { openScene, writeStep, type EncounterPage } from '../../src/ui/encounterMenu.ts';
import { CROSSFADE_MS, Music, MUSIC_FADE_MS } from '../../src/ui/music.ts';
import { NO_VISITS } from '../../src/ui/visits.ts';
import { FakeContext, type FakeSource } from './fakeSound.ts';

const MOODS: readonly EncounterMood[] = ['normal', 'suspicious', 'aggressive', 'scared'];

describe('which arrangement a page plays', () => {
  const start = (scenario: ScenarioId) => createGame(1, { scenario });
  const firstPage = (scenario: ScenarioId) => openScene(start(scenario), false)?.pages[0] as EncounterPage;
  /** What plays on each page, in turn, from the start of a scenario through one action. */
  function play(scenario: ScenarioId, action: Action) {
    const before = start(scenario);
    const result = step(before, action);
    if (!result.ok) throw new Error(result.reason);
    const { screens } = writeStep(before, action, result.state, result.events, NO_VISITS);
    const pages = screens.flatMap((screen) => (screen.type === 'encounter' ? screen.pages : []));
    let facing: Facing | null = facingAfter(null, firstPage(scenario), true);
    return pages.map((page) => {
      facing = facingAfter(facing, page, true);
      return { mood: facing?.mood ?? null, text: page.lines.map((line) => line.text).join(' ') };
    });
  }

  it.each([
    ['meet-friendly', 'normal'],
    ['meet-wary', 'normal'],
    ['meet-hostile', 'aggressive'],
    ['talk-frightened', 'scared'],
    ['threat-from-loaded-gun', 'aggressive'],
    ['hospital-pursuit', 'scared'],
    ['seen-first-outdoors', 'normal'],
    ['ambushed', 'aggressive'],
    ['killer-met', null],
    ['killer-seen-first', null],
  ] as const)('starts %s as %s', (scenario, mood) => {
    expect(facingAfter(null, firstPage(scenario), true)?.mood ?? null).toBe(mood);
  });

  it('turns aggressive with the page on which they fight', () => {
    const [first] = play('meet-friendly', { type: 'attack' });
    expect(first?.text).toContain('The man hits you');
    expect(first?.mood).toBe('aggressive');
  });

  it('keeps what a later page tells to that page', () => {
    const [blow, answer] = play('seen-first-outdoors', { type: 'attack' });
    expect(blow?.mood).toBe('normal');
    expect(answer?.text).toContain('The woman hits you');
    expect(answer?.mood).toBe('aggressive');
  });

  const view = firstPage('meet-friendly').view as NonNullable<EncounterPage['view']>;
  const page: EncounterPage = { ...firstPage('meet-friendly'), view };
  const was: Facing = { otherId: view.otherId, mood: 'suspicious' };

  it('goes on between pages and without a view, until the encounter is over', () => {
    for (const onScreen of [null, { ...page, view: null }]) {
      expect(facingAfter(was, onScreen, true)).toBe(was);
      expect(facingAfter(was, onScreen, false)).toBeNull();
    }
    expect(facingAfter(was, page, false)).toEqual({ otherId: view.otherId, mood: 'normal' });
  });

  it('is silent for a body or a killer, whatever the page tells', () => {
    expect(facingAfter(was, { ...page, view: { ...view, mood: null }, tells: 'aggressive' }, true)).toBeNull();
  });

  it('stays the same encounter while whom the player faces changes in a fight of several', () => {
    const next = { ...view, otherId: view.otherId + 1 };
    const fighters = [{ id: view.otherId }, { id: next.otherId }] as unknown as NonNullable<EncounterPage['fighters']>;
    expect(facingAfter(was, { ...page, view: next, fighters }, true)?.otherId).toBe(view.otherId);
    expect(facingAfter(was, { ...page, view: next }, true)?.otherId).toBe(next.otherId);
  });

  it('knows what tells of an attack and of running', () => {
    const own = { contestantId: 0, otherId: 1 };
    const told = (event: object, hasRouted = false) => moodTold({ ...own, ...event } as ContestantEvent, hasRouted);
    expect(told({ type: 'struck', by: 'them' })).toBe('aggressive');
    expect(told({ type: 'struck', by: 'you' })).toBeNull();
    expect(told({ type: 'ran-off' })).toBe('scared');
    expect(told({ type: 'truce-offered', by: 'them' })).toBe('scared');
    expect(told({ type: 'threat-answered', answer: 'ran' })).toBe('scared');
    expect(told({ type: 'encounter-over', how: 'they-fled' })).toBe('scared');
    expect(told({ type: 'encounter-over', how: 'they-left' })).toBeNull();
    expect(told({ type: 'encounter-over', how: 'they-left' }, true)).toBe('scared');
  });
});

describe('encounter music', () => {
  const LOOP = 29;
  let contexts: FakeContext[];
  beforeEach(() => {
    vi.useFakeTimers();
    contexts = [];
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  const wait = (ms = MUSIC_FADE_MS + 100) => vi.advanceTimersByTimeAsync(ms);
  const facing = (mood: EncounterMood, otherId = 3): Facing => ({ otherId, mood });

  /** A game out on the island. The contexts are in the order world, hospital, ambush, encounter. */
  async function outside() {
    const music = new Music({
      load: async () => new ArrayBuffer(8),
      places: { hospital: async () => [new ArrayBuffer(11), new ArrayBuffer(43)] },
      loadAmbush: async () => new ArrayBuffer(17),
      // Each a file of its own length, to tell them apart.
      loadEncounter: async () =>
        Object.fromEntries(MOODS.map((mood, index) => [mood, new ArrayBuffer(LOOP + index)])) as Record<EncounterMood, ArrayBuffer>,
      createContext: () => (contexts.push(new FakeContext()), contexts.at(-1) as FakeContext),
      storage: null,
    });
    music.setLoudness('full', 'world');
    music.onGesture();
    await wait();
    const [world, hospital, ambush, encounter] = contexts as [FakeContext, FakeContext, FakeContext, FakeContext];
    return { music, world, hospital, ambush, encounter };
  }

  const current = ({ started }: FakeContext) => started.filter(({ stoppedAt }) => stoppedAt === Infinity);
  const moodOf = ({ buffer }: FakeSource) => MOODS[(buffer as { duration: number }).duration - LOOP];
  const heard = (context: FakeContext) => current(context).filter(({ output }) => (output?.gain.value ?? 0) > 0).map(moodOf);

  it('starts its four arrangements together, looping, with only one to be heard', async () => {
    const { music, world, encounter } = await outside();
    expect(encounter).toMatchObject({ state: 'suspended', started: [] });
    music.setLoudness('full', 'encounter', facing('suspicious'));
    expect(current(encounter).map(moodOf)).toEqual(MOODS);
    expect(new Set(encounter.started.map(({ startedAt }) => startedAt)).size).toBe(1);
    expect(encounter.started.every(({ loop }) => loop)).toBe(true);
    expect(heard(encounter)).toEqual(['suspicious']);
    // Not faded in.
    expect(encounter.fadedFrom).toBe(encounter.volume);
    expect(encounter.volume).toBeGreaterThan(0);
    expect(world.volume).toBe(0);
  });

  it('crossfades to another mood without starting anything', async () => {
    const { music, encounter } = await outside();
    music.setLoudness('full', 'encounter', facing('normal'));
    await wait(3000);
    music.setLoudness('full', 'encounter', facing('aggressive'));
    expect(encounter.started).toHaveLength(4);
    expect(current(encounter)).toHaveLength(4);
    const gains = current(encounter).map((source) => source.output?.gain);
    expect(gains.map((gain) => [gain?.fadedFrom, gain?.value])).toEqual([[1, 0], [0, 0], [0, 1], [0, 0]]);
    expect(gains[2]?.lasts).toBeCloseTo(CROSSFADE_MS / 1000);
  });

  it('starts over for the next encounter, and for somebody else straight after', async () => {
    const { music, encounter } = await outside();
    music.setLoudness('full', 'encounter', facing('scared'));
    await wait();
    music.setLoudness('full', 'encounter', facing('normal', 4));
    expect(encounter.started).toHaveLength(8);
    expect(heard(encounter)).toEqual(['normal']);
    expect(encounter.started[3]?.stoppedAt).toBeLessThanOrEqual(encounter.started[4]?.startedAt ?? 0);
    await wait();
    music.setLoudness('full', 'world', null);
    await wait();
    expect(encounter.state).toBe('suspended');
    music.setLoudness('full', 'encounter', facing('aggressive', 4));
    expect(encounter.started).toHaveLength(12);
    expect(heard(encounter)).toEqual(['aggressive']);
    music.newVisit();
    music.setLoudness('full', 'encounter', facing('aggressive', 4));
    expect(encounter.started).toHaveLength(16);
  });

  it('lets the world theme and a visit to a large place go on afterwards', async () => {
    const { music, world, hospital, encounter } = await outside();
    music.setLoudness('full', 'encounter', facing('normal'));
    await wait();
    const { currentTime } = world;
    await wait(30_000);
    music.setLoudness('full', 'world', null);
    expect(world).toMatchObject({ state: 'running', currentTime });
    expect(world.started).toHaveLength(1);
    music.setLoudness('full', 'hospital');
    await wait(3000);
    music.setLoudness('full', 'encounter', facing('scared'));
    await wait(30_000);
    expect(hospital.state).toBe('suspended');
    music.setLoudness('full', 'hospital', null);
    expect(hospital).toMatchObject({ state: 'running' });
    expect(current(hospital)).toHaveLength(2);
    expect(hospital.started).toHaveLength(2);
    expect(encounter.volume).toBe(0);
  });

  it('gives way to the ambush', async () => {
    const { music, ambush, encounter } = await outside();
    music.setLoudness('full', 'encounter', facing('normal'));
    await wait();
    music.setLoudness('full', 'ambush', null);
    expect(encounter.volume).toBe(0);
    expect(ambush.volume).toBeGreaterThan(0);
  });

  it('can be muted and hidden halfway through a crossfade', async () => {
    const { music, encounter } = await outside();
    music.setLoudness('full', 'encounter', facing('normal'));
    await wait();
    for (const [mood, off, on] of [
      ['aggressive', () => music.toggleMute(), () => music.toggleMute()],
      ['scared', () => music.setHidden(true), () => music.setHidden(false)],
    ] as const) {
      music.setLoudness('full', 'encounter', facing(mood));
      await wait(CROSSFADE_MS / 2);
      off();
      await wait();
      expect(encounter).toMatchObject({ state: 'suspended', volume: 0 });
      on();
      expect(encounter).toMatchObject({ state: 'running' });
      expect(encounter.volume).toBeGreaterThan(0);
      expect(heard(encounter)).toEqual([mood]);
    }
    expect(encounter.started).toHaveLength(4);
  });

  it('comes in the mood there is by then, if it could not start before', async () => {
    const { music, encounter } = await outside();
    music.toggleMute();
    music.setLoudness('full', 'encounter', facing('normal'));
    music.setLoudness('full', 'encounter', facing('scared'));
    expect(encounter.started).toHaveLength(0);
    music.toggleMute();
    expect(heard(encounter)).toEqual(['scared']);
  });
});
