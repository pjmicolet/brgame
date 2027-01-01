import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createGame, encounterView, isAlive, step, type Action, type ContestantEvent, type EncounterMood, type GameState, type ScenarioId } from '../../src/sim/index.ts';
import { facingAfter, moodTold, type Facing } from '../../src/ui/encounterMusic.ts';
import { openScene, writeStep, type EncounterPage } from '../../src/ui/encounterMenu.ts';
import { CROSSFADE_MS, Music, MUSIC_FADE_MS } from '../../src/ui/music.ts';
import { NO_VISITS } from '../../src/ui/visits.ts';
import { FakeContext, type FakeSource } from './fakeSound.ts';
import { firstSeed, startWithFew } from '../firstSeed.ts';

const MOODS: readonly EncounterMood[] = ['normal', 'suspicious', 'aggressive', 'scared'];

describe('which arrangement a page plays', () => {
  /** The first page of a scenario, with someone in this mood. Who is met decides that, and not only the scenario. */
  const firstPage = (scenario: ScenarioId, mood: EncounterMood | null) =>
    firstSeed(`${scenario} as ${mood}`, (seed) => {
      const state = startWithFew(scenario, seed);
      return encounterView(state)?.mood === mood ? (openScene(state, false)?.pages[0] as EncounterPage) : null;
    });
  const talk: Action = { type: 'talk' };
  const attack: Action = { type: 'attack' };
  /** What plays on each page, in turn, from the start through these actions, and then attacks for as long as there is a fight. */
  function play(start: GameState, actions: readonly Action[]) {
    let state = start;
    let facing: Facing | null = facingAfter(null, openScene(state, false)?.pages[0] as EncounterPage, true);
    const act = (action: Action) => {
      const result = step(state, action);
      if (!result.ok) throw new Error(result.reason);
      const { screens } = writeStep(state, action, result.state, result.events, NO_VISITS);
      state = result.state;
      const pages = screens.flatMap((screen) => (screen.type === 'encounter' ? screen.pages : []));
      return pages.map((page) => {
        facing = facingAfter(facing, page, true);
        const text = page.lines.map((line) => line.text).join(' ');
        return { facing, mood: facing?.mood ?? null, shown: page.view?.otherId, text };
      });
    };
    const played = actions.flatMap(act);
    while (state.encounter?.stage === 'fight') played.push(...act(attack));
    return { pages: played, end: state };
  }
  /** Pages told in a fight that is already on, from events of its own. */
  function tellOf(events: (own: { contestantId: number; otherId: number }) => object[]) {
    const state = createGame(3, { scenario: 'fight-two-each' });
    const first = openScene(state, false)?.pages[0] as EncounterPage;
    const { otherId } = first.view as NonNullable<EncounterPage['view']>;
    const told = events({ contestantId: state.playerId, otherId }) as ContestantEvent[];
    const { screens } = writeStep(state, attack, state, told, NO_VISITS);
    const pages = screens.flatMap((screen) => (screen.type === 'encounter' ? screen.pages : []));
    return { state, first, otherId, pages };
  }

  it.each([
    ['meet-friendly', 'normal'],
    ['meet-wary', 'suspicious'],
    ['meet-hostile', 'aggressive'],
    ['talk-frightened', 'scared'],
    ['threat-from-loaded-gun', 'aggressive'],
    ['hospital-pursuit', 'scared'],
    ['seen-first-outdoors', 'normal'],
    ['ambushed', 'aggressive'],
    ['killer-met', null],
    ['killer-seen-first', null],
  ] as const)('starts %s as %s', (scenario, mood) => {
    expect(facingAfter(null, firstPage(scenario, mood), true)?.mood ?? null).toBe(mood);
  });

  it('turns aggressive with the page on which they fight', () => {
    const first = firstSeed('a friendly one who hits back at once', (seed) => {
      const [page] = play(startWithFew('meet-friendly', seed), [attack]).pages;
      return page?.text.includes(' hits you') ? page : null;
    });
    expect(first.mood).toBe('aggressive');
  });

  it('keeps what a later page tells to that page', () => {
    const [blow, answer] = firstSeed('someone who hits back on the page after the blow', (seed) => {
      const [first, second] = play(startWithFew('seen-first-outdoors', seed), [attack]).pages;
      const isOnlyBlow = first?.text.includes('Caught unready!');
      return first && isOnlyBlow && second?.text.includes(' hits you') ? [first, second] : null;
    });
    expect(blow.mood).toBe('normal');
    expect(answer.mood).toBe('aggressive');
  });

  const friendly = firstPage('meet-friendly', 'normal');
  const view = friendly.view as NonNullable<EncounterPage['view']>;
  const page: EncounterPage = { ...friendly, view };
  const was: Facing = { otherId: view.otherId, mood: 'suspicious' };

  it('goes on between pages and without a view, until the encounter is over', () => {
    for (const onScreen of [null, { ...page, view: null }]) {
      expect(facingAfter(was, onScreen, true)).toBe(was);
      expect(facingAfter(was, onScreen, false)).toBeNull();
    }
    expect(facingAfter(was, page, false)).toMatchObject({ otherId: view.otherId, mood: 'normal' });
  });

  it('is silent for a body or a killer, whatever the page tells', () => {
    expect(facingAfter(was, { ...page, view: { ...view, mood: null }, tells: 'aggressive' }, true)).toBeNull();
  });

  it('stays the same encounter while whom the player faces changes, until it is over', () => {
    const next = { ...view, otherId: view.otherId + 1 };
    const before = facingAfter(null, page, true);
    const changed = facingAfter(before, { ...page, view: next, meeting: {} }, true);
    expect(changed).toMatchObject({ otherId: view.otherId, since: before?.since });
    const over = facingAfter(before, { ...page, isOver: true }, true);
    expect(facingAfter(over, { ...page, view: next, isOver: true }, true)?.since).toBe(before?.since);
    // Another one, even with the same person and even if it is over on the page that starts it.
    for (const isOver of [false, true]) {
      const meeting = {};
      expect(facingAfter(over, { ...page, meeting, isOver }, true)?.since).toBe(meeting);
    }
    expect(facingAfter(facingAfter(before, { ...page, view: null, isOver: true }, true), { ...page, meeting: {} }, true)?.since).not.toBe(before?.since);
  });

  it.each([
    ['the player dies', 50, [talk], 'You are dead'],
    ['the player dies, with few on the island', 12, [], 'You are dead'],
    ['the last one runs off', 12, [talk], 'breaks off and runs'],
  ] as const)('stays the same encounter in a fight of several when %s', (ending, contestants, actions, words) => {
    const { pages, last } = firstSeed(`${ending}, while facing somebody else than at first`, (seed) => {
      const { pages, end } = play(createGame(seed, { scenario: 'fight-two-each', contestants }), actions);
      const last = pages.findLast(({ text }) => text.includes(words));
      // Whoever is killed later in the same step has no mood any more.
      const isShownAlive = end.contestants.some((one) => one.id === last?.shown && isAlive(one));
      return last && isShownAlive && last.shown !== pages[0]?.shown ? { pages, last } : null;
    });
    expect(last.facing).not.toBeNull();
    const heard = pages.flatMap(({ facing }) => facing ?? []);
    expect(new Set(heard.map(({ otherId }) => otherId)).size).toBe(1);
    expect(new Set(heard.map(({ since }) => since)).size).toBe(1);
  });

  it('stays the same encounter when the one who runs off last is not the one faced first', () => {
    const state = createGame(3, { scenario: 'fight-two-each' });
    const first = openScene(state, false)?.pages[0] as EncounterPage;
    const other = first.fighters?.find(({ id, side }) => side !== 'yours' && id !== first.view?.otherId)?.id as number;
    // By the end of the step it is the other one whom the player faces.
    const after = { ...state, encounter: { ...state.encounter, other, stage: 'chase', fight: null } } as GameState;
    const ran: ContestantEvent = { type: 'ran-off', contestantId: state.playerId, otherId: other, room: 0 };
    const [screen] = writeStep(state, attack, after, [ran], NO_VISITS).screens;
    const pages = screen?.type === 'encounter' ? screen.pages : [];
    const last = pages.find(({ view }) => view?.otherId === other) as EncounterPage;
    expect(last).toMatchObject({ fighters: null, view: { otherId: other } });
    const before = facingAfter(null, first, true);
    expect(facingAfter(before, last, true)).toMatchObject({ otherId: before?.otherId, since: before?.since, mood: 'scared' });
  });

  it('starts another encounter for somebody met in the same step as the last one ended', () => {
    const { first, pages } = tellOf(({ contestantId, otherId }) => [
      { type: 'encounter-over', contestantId, otherId, how: 'they-fled' },
      { type: 'encounter', contestantId, otherId: otherId === 1 ? 2 : 1, how: 'you-noticed', asksForFood: false },
    ]);
    let facing = facingAfter(null, first, true);
    const since = pages.map((page) => (facing = facingAfter(facing, page, true))?.since);
    expect(since[0]).toBe(first.meeting);
    expect(since.at(-1)).not.toBe(first.meeting);
  });

  it('is scared from the page on which the one faced tries to run', () => {
    const moods = firstSeed('someone who fights, then tries to run, and is faced until the end', (seed) => {
      const { pages } = play(startWithFew('fight-two-each', seed), [talk]);
      const at = pages.findIndex(({ text }) => text.includes('tries to run'));
      const [before, ...since] = pages.slice(at - 1);
      const isFacedOn = since.every(({ facing, shown }) => facing === null || shown === before?.shown);
      return at > 0 && before?.mood === 'aggressive' && isFacedOn ? since.map(({ mood }) => mood) : null;
    });
    expect(moods[0]).toBe('scared');
    expect(moods).not.toContain('aggressive');
  });

  it.each(['fled', 'flee-failed'] as const)('is scared by the deed %s of the one faced, and of nobody else', (deed) => {
    const told = (isFaced: boolean) =>
      tellOf(({ contestantId, otherId }) => {
        const by = isFaced ? otherId : contestantId;
        return [{ type: 'deed', contestantId, otherId: by, by, deed }];
      });
    expect(told(true).first.view?.mood).toBe('aggressive');
    expect(told(true).pages[0]?.tells).toBe('scared');
    const { state, otherId } = told(true);
    const other = state.contestants.find(({ id }) => id !== otherId && id !== state.playerId)?.id as number;
    for (const by of [other, state.playerId]) {
      const { pages } = tellOf(({ contestantId }) => [{ type: 'deed', contestantId, otherId: by, by, deed }]);
      expect(pages.map(({ tells }) => tells)).not.toContain('scared');
    }
  });

  it('goes on being scared on the pages after the one that tells it', () => {
    const { pages } = tellOf(({ contestantId, otherId }) => [
      { type: 'flee-failed', contestantId, otherId, by: 'them' },
      ...Array(6).fill({ type: 'struck', contestantId, otherId, by: 'you', weapon: null, result: 'light', damage: null, isEmpty: false }),
    ]);
    expect(pages.length).toBeGreaterThan(1);
    expect(pages.slice(0, -1).map(({ tells }) => tells)).toEqual(Array(pages.length - 1).fill('scared'));
  });

  it('knows what tells of an attack and of running', () => {
    const own = { contestantId: 0, otherId: 1 };
    const told = (event: object, hasRouted = false) => moodTold({ ...own, ...event } as ContestantEvent, hasRouted);
    expect(told({ type: 'struck', by: 'them' })).toBe('aggressive');
    expect(told({ type: 'struck', by: 'you' })).toBeNull();
    expect(told({ type: 'ran-off' })).toBe('scared');
    expect(told({ type: 'flee-failed', by: 'them' })).toBe('scared');
    expect(told({ type: 'flee-failed', by: 'you' })).toBeNull();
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

  it('starts over for another encounter with the same person', async () => {
    const { music, encounter } = await outside();
    const since = {};
    music.setLoudness('full', 'encounter', { ...facing('normal'), since });
    music.setLoudness('full', 'encounter', { ...facing('scared'), since });
    expect(encounter.started).toHaveLength(4);
    music.setLoudness('full', 'encounter', { ...facing('scared'), since: {} });
    expect(encounter.started).toHaveLength(8);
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
