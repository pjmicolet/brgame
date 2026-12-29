import { describe, expect, it } from 'vitest';
import {
  companionsView,
  createGame,
  encounterChoices,
  encounterView,
  step,
  visibleScene,
  type Action,
  type Contestant,
  type ContestantEvent,
  type Door,
  type EncounterAction,
  type GameEvent,
  type GameState,
  type PlaceId,
  type ScenarioId,
  type Scene,
} from '../../src/sim/index.ts';
import { describePlace } from '../../src/sim/places.ts';
import { Clicks, type KeyPress } from '../../src/ui/clicks.ts';
import { layoutWays, rowsOf } from '../../src/ui/doorLayout.ts';
import { placeInRow, WAY_OUT, waysFrom } from '../../src/ui/doors.ts';
import { answerEncounter, entriesOf, isDeciding, reopen, UNANSWERED_HINTS, writeStep, type EncounterMenu, type Written } from '../../src/ui/encounterMenu.ts';
import { hasGlyph, textWidth, wrapText } from '../../src/ui/glyphs.ts';
import { NO_MEMORY, rememberAction, rememberStart, type Memory } from '../../src/ui/memory.ts';
import { describeCompany, describeRunning, type OnTheRun } from '../../src/ui/onTheRun.ts';
import { PlaceMode } from '../../src/ui/placeMode.ts';
import { roomName } from '../../src/ui/placeText.ts';
import { RIGHT, TEXT_LINES, TEXT_WIDTH, textLines } from '../../src/ui/style.ts';
import { NO_VISITS, rememberScene, visitTo, type Visits } from '../../src/ui/visits.ts';

const press = (code: string, repeat = false): KeyPress => ({ code, key: code, repeat, shiftKey: false });
const playerOf = (state: GameState) => state.contestants[state.playerId] as Contestant;
const sceneOf = (state: GameState) => visibleScene(state, state.playerId) as Scene;
const withPlayer = (state: GameState, changes: Partial<Contestant>): GameState => ({
  ...state,
  contestants: state.contestants.map((one) => (one.id === state.playerId ? { ...one, ...changes } : one)),
});

// Doors

const ISLANDS = Array.from({ length: 12 }, (_, i) => createGame(i + 1, { contestants: 1 }));
const hospitalOf = (state: GameState): PlaceId => `site:${state.sites.find(({ kind }) => kind === 'hospital')?.id as number}`;
const standIn = (state: GameState, room: number, from: number | null): GameState =>
  withPlayer(state, { location: { place: hospitalOf(state), room, ...(from !== null && { cameFrom: { room: from, at: state.time } }) } });

interface Look {
  state: GameState;
  visits: Visits;
}
/** Every room of the hospitals, from every door, having seen nothing else, only the way in, or everything. */
const LOOKS: Look[] = ISLANDS.flatMap((state) => {
  const rooms = describePlace(state, hospitalOf(state)).rooms.map((_, room) => sceneOf(standIn(state, room, null)));
  const seeing = (scenes: readonly Scene[]) => scenes.reduce<Visits>((visits, scene) => rememberScene(visits, scene, null), NO_VISITS);
  return rooms.flatMap((scene) => [
    { state: standIn(state, scene.room, null), visits: seeing([scene]) },
    ...scene.doors.flatMap((from) =>
      [[rooms[from] as Scene, scene], rooms].map((seen) => ({ state: standIn(state, scene.room, from), visits: seeing(seen) })),
    ),
  ]);
});

describe('the doors of a large place', () => {
  it('have names of their own, which fit in the panel in letters that exist', () => {
    for (const { state, visits } of LOOKS) {
      const ways = waysFrom(state, visits);
      const names = ways.map(({ name }) => name);
      expect(new Set(names).size, names.join()).toBe(names.length);
      expect([...names.join('')].every(hasGlyph)).toBe(true);
      expect(names.join()).not.toMatch(/\d/);
      const places = layoutWays(ways);
      for (const { x, width } of places) expect(x + width, names.join()).toBeLessThanOrEqual(RIGHT);
      expect(rowsOf(places), names.join()).toBeLessThanOrEqual(TEXT_LINES);
    }
  });

  it('name only rooms the player has seen, and mark the one they came from', () => {
    for (const { state, visits } of LOOKS) {
      const seen = visitTo(visits, hospitalOf(state)).rooms;
      const from = playerOf(state).location?.cameFrom?.room;
      for (const { to, name, phrase, isBack } of waysFrom(state, visits)) {
        expect(isBack).toBe(from !== undefined && to === from);
        if (to === 'outside') expect(name).toBe(WAY_OUT);
        else if (seen[to]) expect(name).toMatch(isBack ? /^Back to the / : new RegExp(`^${roomName(seen[to].kind as never)}$`));
        else expect(phrase).toBe(`through the ${name.toLowerCase()}`);
      }
    }
  });

  it('go by their place among all of them until then, whatever wall they are on', () => {
    const rowOf = (count: number) => Array.from({ length: count }, (_, i) => placeInRow(i, count));
    expect([1, 2, 3, 5].map(rowOf)).toEqual([
      ['Door'],
      ['Left door', 'Right door'],
      ['Left door', 'Middle door', 'Right door'],
      ['First door', 'Second door', 'Third door', 'Fourth door', 'Fifth door'],
    ]);
    const counts = new Set<number>();
    for (const { state, visits } of LOOKS) {
      const seen = visitTo(visits, hospitalOf(state)).rooms;
      const doors = waysFrom(state, visits).filter(({ to }) => to !== 'outside');
      counts.add(doors.length);
      // Those with the name of a room still count.
      doors.forEach(({ to, name }, i) => seen[to as number] || expect(name).toBe(placeInRow(i, doors.length)));
    }
    expect([...counts]).toEqual(expect.arrayContaining([1, 2, 5]));
  });

  it('are called the same in the picture, where they stand in the same order', () => {
    for (const { state, visits } of LOOKS) {
      const mode = new PlaceMode();
      mode.update(state);
      const ways = mode.ways(state, visits);
      expect(ways.map(({ name }) => name)).toEqual(waysFrom(state, visits).map(({ name }) => name));
      const doors = ways.filter(({ to }) => to !== 'outside');
      const across = doors.map(({ box }) => box.left + box.width / 2);
      expect(across).toEqual([...across].sort((a, b) => a - b));
      for (const { to, name, mark } of doors) {
        mode.point(mark.point);
        expect(mode.choice(visits)).toMatchObject({ label: name, action: { type: 'go', room: to } });
      }
    }
  });
});

// Playing

interface Played {
  before: GameState;
  action: Action;
  after: GameState;
  events: readonly GameEvent[];
  /** What the player remembers before and after. */
  known: Memory;
  memory: Memory;
  written: Written;
}

function act(before: GameState, action: Action, known: Memory): Played {
  const result = step(before, action);
  if (!result.ok) throw new Error(`${JSON.stringify(action)}: ${result.reason}`);
  const { state: after, events } = result;
  const written = writeStep(before, action, after, events, known.visits, known.run);
  return { before, action, after, events, known, written, memory: rememberAction(known, before, action, result) };
}

const textOf = ({ screens, message }: Written): string =>
  [...screens.flatMap((screen) => (screen.type === 'encounter' ? screen.pages.flatMap(({ lines }) => lines.map(({ text }) => text)) : 'lines' in screen ? screen.lines : [])), message ?? ''].join(' ');
const typesOf = ({ events }: Pick<Played, 'events'>) => events.map(({ type }) => type);
const awayFrom = (state: GameState) => encounterChoices(state).filter((one): one is Extract<EncounterAction, { type: 'flee' | 'slip-away' }> => one.type === 'flee' || one.type === 'slip-away');

const SEEDS = Array.from({ length: 24 }, (_, i) => i + 1);

/** Run, by any door but the one back, for as long as it takes. */
function runFrom(scenario: ScenarioId, seed: number): Played[] {
  let state = createGame(seed, { contestants: 12, scenario });
  let memory = rememberStart(state);
  const steps: Played[] = [];
  for (let i = 0; i < 14 && state.outcome === null && playerOf(state).location; i++) {
    const back = playerOf(state).location?.cameFrom?.room;
    const pick = (doors: readonly Door[]) => doors.find((door) => door !== back && door !== 'outside') ?? doors[0];
    const stage = encounterView(state)?.stage;
    if (stage && stage !== 'fight') break;
    const room = pick(stage ? awayFrom(state).map((one) => one.room as Door) : sceneOf(state).doors) as Door;
    const action: Action = stage ? { type: 'flee', room } : { type: 'go', room: room as number };
    const played = act(state, action, memory);
    steps.push(played);
    ({ after: state, memory } = played);
  }
  return steps;
}

const runs = [...SEEDS.flatMap((seed) => runFrom('hospital-attacked', seed)), ...SEEDS.flatMap((seed) => runFrom('hospital-chased', seed))];
const pursuerIn = ({ after }: Played) => after.flights?.find(({ runner }) => runner === after.playerId)?.pursuer ?? null;
const intoRoom = runs.filter((one) => one.memory.run !== null && one.after.encounter === null && typesOf(one).includes('changed-room'));
const heard = intoRoom.filter((one) => typesOf(one).includes('heard-footsteps'));
const silent = intoRoom.filter((one) => pursuerIn(one) !== null && !typesOf(one).includes('heard-footsteps'));
const alone = intoRoom.filter((one) => pursuerIn(one) === null);
const caught = runs.filter((one) => typesOf(one).includes('changed-room') && one.events.some((event) => event.type === 'fight-started' && event.by === 'them' && event.isSurprise));

/** Loaded by a name that TypeScript does not follow, as there is no canvas in the tests. */
const HUD: string = '../../src/ui/hud.ts';
const { drawHud } = (await import(HUD)) as { drawHud: (context: unknown, clicks: Clicks, model: unknown) => void };

/** Everything the player gets to see, drawn into a list. */
function screenOf({ after, memory, written }: Played): string {
  const drawn: unknown[] = [];
  const context = new Proxy({} as Record<string, unknown>, {
    get: (target, name: string) => target[name] ?? ((...args: unknown[]) => drawn.push([name, target.fillStyle, ...args])),
    set: (target, name: string, value) => ((target[name] = value), true),
  });
  const mode = new PlaceMode();
  mode.update(after, memory.run !== null);
  const place = { scene: sceneOf(after), choice: mode.choice(memory.visits), ways: mode.ways(after, memory.visits), run: memory.run };
  const message = wrapText(written.message ?? '', TEXT_WIDTH);
  drawHud(context, new Clicks(), {
    state: after, player: playerOf(after), message, place, menu: null, ground: null, notes: [], blink: false,
    flagging: null, toast: null, writesFiles: false, isMuted: false, scenario: null,
  });
  return JSON.stringify([drawn, written, memory.run, mode.pointer]);
}

/** The same with nobody after the player, and whoever was after them somewhere else. */
function withoutPursuer(one: Played): Played {
  const pursuer = pursuerIn(one);
  const { flights: _, ...state } = one.after;
  const contestants = state.contestants.map((other) => (other.id === pursuer ? { ...other, activity: null, location: null } : other));
  const after: GameState = { ...state, contestants };
  const { known, before, action, events } = one;
  return { ...one, after, written: writeStep(before, action, after, events, known.visits, known.run), memory: rememberAction(known, before, action, { state: after, events }) };
}

describe('running into another room', () => {
  it('happens in every way there is', () => {
    for (const list of [heard, silent, alone, caught]) expect(list.length).toBeGreaterThan(5);
  });

  it('says at once where the player is, what they hear, and that stopping costs time', () => {
    for (const one of intoRoom) {
      expect(one.written.screens).toEqual([]);
      const isHeard = typesOf(one).includes('heard-footsteps');
      expect(one.memory.run?.isHeard).toBe(isHeard);
      expect(one.written.message?.startsWith(describeRunning(one.after, isHeard)), one.written.message ?? '').toBe(true);
      expect(one.written.message).toContain(isHeard ? 'Footsteps behind you!' : 'You hear no footsteps.');
      expect(one.written.message).toContain('Stopping costs time.');
      // Nobody is named, as the player only hears them.
      expect(one.written.message).not.toMatch(/the (man|woman)\b|\b(he|she)\b/);
    }
  });

  it('shows nothing of someone who follows without a sound', () => {
    for (const one of silent) expect(screenOf(one)).toBe(screenOf(withoutPursuer(one)));
    // Nor does it say anything else than when there really is nobody.
    const plain = (one: Played) => one.written.message?.replace(/the [A-Za-z- ]+?\./, 'X.').slice(0, 60);
    expect(new Set(silent.map(plain))).toEqual(new Set(alone.map(plain)));
  });

  it('points at nothing there until the player moves, so that one more key press goes nowhere', () => {
    for (const { before, after, memory } of intoRoom) {
      const mode = new PlaceMode();
      mode.update(before);
      mode.update(after, true);
      expect(mode.choice(memory.visits)).toBeNull();
      const ways = waysFrom(after, memory.visits);
      const actions = ways.map(() => (mode.jump(1, true), JSON.stringify(mode.choice(memory.visits)?.action)));
      for (const { to } of ways) expect(actions).toContain(JSON.stringify(to === 'outside' ? { type: 'leave' } : { type: 'go', room: to }));
    }
  });

  it('goes on until they stop for something that takes time, whether or not anyone was there', () => {
    const free = alone.find(({ after }) => sceneOf(after).things.length > 0) as Played;
    const thing = sceneOf(free.after).things[0]?.id as number;
    expect(act(free.after, { type: 'inspect', thing }, free.memory).memory.run).toBeNull();
    const onwards = act(free.after, { type: 'go', room: sceneOf(free.after).doors[0] as number }, free.memory);
    if (!onwards.after.encounter) expect(onwards.memory.run).not.toBeNull();
  });

  it('tells being caught on one page, by the one they ran from', () => {
    for (const one of caught) {
      const [menu] = one.written.screens as [EncounterMenu];
      const text = menu.pages[0]?.lines.map((line) => line.text).join(' ') ?? '';
      expect(menu.pages[0]).toMatchObject({ screen: 'fight', isAttack: true });
      expect(text).toMatch(/^You only get as far as the .*attacks you before you see it coming!$/);
      if (one.action.type === 'flee') expect(text).toContain('catches up with you');
      expect(textOf(one.written)).not.toMatch(/You get away|hear no footsteps|Footsteps/);
      expect(one.memory.run).toBeNull();
    }
  });

  it('fits beside any number of companions, for every room', () => {
    const { after } = createCompany(1);
    const [mate] = companionsView(after);
    expect(mate).toBeDefined();
    for (const { state } of LOOKS) {
      for (const isHeard of [false, true]) {
        const text = describeRunning(state, isHeard);
        expect([...text].every(hasGlyph)).toBe(true);
        for (const [mates, more] of [[1, 'Your companion falls behind.'], [2, 'Both keep up.'], [2, 'Both fall behind.'], [2, 'No. 3 falls behind.']] as const) {
          expect(wrapText(`${text} ${more}`, TEXT_WIDTH).length, `${text} ${more}`).toBeLessThanOrEqual(textLines(mates));
        }
      }
    }
  });
});

describe('choosing a door', () => {
  const fights = SEEDS.slice(0, 8).map((seed) => createGame(seed, { contestants: 12, scenario: 'hospital-attacked' }));

  /** The list of doors, opened from the choice to run. */
  function pick(state: GameState): EncounterMenu {
    const at = entriesOf(state, false).findIndex(({ use }) => use === 'door');
    const answer = answerEncounter({ ...reopen(state), choice: at }, state, press('Enter'), 0);
    if (answer?.type !== 'menu') throw new Error('No doors');
    return answer.menu;
  }

  it('comes up once, instead of a choice for each door, and offers every one of them', () => {
    for (const state of fights) {
      expect(entriesOf(state, false).filter(({ label }) => label === 'Run')).toHaveLength(1);
      expect(isDeciding(pick(state), state)).toBe(true);
      const offered = awayFrom(state).map(({ room }) => room);
      expect(waysFrom(state, NO_VISITS).map(({ to }) => to).sort()).toEqual([...offered].sort());
      waysFrom(state, NO_VISITS).forEach(({ to }, choice) => {
        expect(answerEncounter({ ...pick(state), choice }, state, press('Enter'), 0)).toEqual({ type: 'act', action: { type: 'flee', room: to } });
      });
    }
  });

  it('takes no key from before for an answer, and needs no wait', () => {
    for (const state of fights) {
      const menu = pick(state);
      expect(menu.choice).toBeNull();
      for (const code of ['Enter', 'Space', 'KeyE']) expect(answerEncounter(menu, state, press(code), 0)).toBeNull();
      for (const code of ['ArrowRight', 'Enter']) expect(answerEncounter(menu, state, press(code, true), 0)).toBeNull();
      const chosen = answerEncounter(menu, state, press('ArrowRight'), 250);
      expect(chosen).toMatchObject({ type: 'menu', menu: { choice: 0 } });
      if (chosen?.type !== 'menu') continue;
      expect(answerEncounter(chosen.menu, state, press('Enter', true), 250)).toBeNull();
      expect(answerEncounter(chosen.menu, state, press('Enter'), 250)).toMatchObject({ type: 'act' });
    }
  });

  it('goes back to the choice to run', () => {
    const [state] = fights as [GameState];
    const back = answerEncounter(pick(state), state, press('Escape'), 0);
    if (back?.type !== 'menu') throw new Error('Still there');
    expect(back.menu.isPickingDoor).toBe(false);
    expect(entriesOf(state, false)[back.menu.choice ?? -1]?.use).toBe('door');
  });
});

describe('someone who runs from the player', () => {
  const starts = SEEDS.map((seed) => createGame(seed, { contestants: 12, scenario: 'hospital-pursuit' }));

  function chase(state: GameState): Played[] {
    const steps: Played[] = [];
    let memory = rememberStart(state);
    while (encounterView(state)?.stage === 'chase') {
      const played = act(state, { type: 'chase' }, memory);
      steps.push(played);
      ({ after: state, memory } = played);
    }
    return steps;
  }
  const chases = starts.map(chase);
  const steps = chases.flat();
  const endOf = (how: string) => steps.filter(({ events }) => events.some((event) => event.type === 'encounter-over' && event.how === how));

  it('opens with nothing selected, so that one more key press goes after nobody', () => {
    const [state] = starts as [GameState];
    const menu = reopen(state);
    expect(menu.choice).toBeNull();
    expect(answerEncounter(menu, state, press('Enter'), 0)).toBeNull();
    expect(entriesOf(state, false).map(({ label }) => label)).toEqual(['Go after', 'Let go']);
    for (const hint of Object.values(UNANSWERED_HINTS)) expect(textWidth(hint)).toBeLessThanOrEqual(TEXT_WIDTH);
  });

  it('says by which door, after every room, and then a single key is enough to go on', () => {
    const onwards = steps.filter((one) => typesOf(one).includes('ran-off'));
    expect(onwards.length).toBeGreaterThan(3);
    for (const one of onwards) {
      const menu = one.written.screens.at(-1) as EncounterMenu;
      expect(menu).toMatchObject({ choice: 0, pages: [{ screen: 'fight', figure: 'there', view: { stage: 'chase' } }] });
      const to = encounterView(one.after)?.runsTo;
      const way = waysFrom(one.after, one.known.visits).find((other) => other.to === to);
      expect(textOf(one.written)).toMatch(/^You reach the /);
      expect(textOf(one.written)).toContain(`runs on ${way?.phrase}.`);
    }
  });

  it('says what came of it', () => {
    const caughtUp = steps.filter((one) => one.events.some((event) => event.type === 'encounter' && event.how === 'you-caught-up'));
    const [lost, out] = [endOf('lost-them'), endOf('they-got-out')];
    for (const list of [caughtUp, lost, out]) expect(list.length).toBeGreaterThan(0);
    for (const one of caughtUp) {
      expect(textOf(one.written)).toMatch(/^You catch up with .*\. The first move is yours\./);
      expect(textOf(one.written)).not.toMatch(/You attack/);
      expect(one.written.screens).toHaveLength(1);
    }
    for (const one of lost) expect(textOf(one.written)).toMatch(/You have lost (him|her)\./);
    for (const one of out) expect(textOf(one.written)).toMatch(/(He|She) is out of the building\. You are too late\./);
    const let_ = act(starts[0] as GameState, { type: 'let-go' }, NO_MEMORY);
    expect(textOf(let_.written)).toMatch(/You let (him|her) go\./);
  });
});

/** The same encounter, but in the back corridor of the hospital, with everyone who is there. */
function moveInside(state: GameState): GameState {
  const site = state.sites.find(({ kind }) => kind === 'hospital') as GameState['sites'][number];
  const people = encounterView(state)?.fight?.people.map(({ id }) => id) ?? [];
  const ids = new Set([state.playerId, state.encounter?.other, ...people]);
  const location = { place: hospitalOf(state), room: 5 };
  return { ...state, contestants: state.contestants.map((one) => (ids.has(one.id) ? { ...one, position: site.position, location, discovered: [site.id] } : one)) };
}

describe('getting away by a door', () => {
  it('without being seen says so at once, and is not running', () => {
    // Awake, they nearly always notice someone who crosses a room. Asleep, never.
    const met = SEEDS.map((seed): GameState => {
      const state = moveInside(createGame(seed, { contestants: 12, scenario: 'meet-unaware' }));
      if (seed % 2) return state;
      const activity = { action: { type: 'sleep', hours: 8 }, startedAt: state.time, endsAt: state.time + 1000 } as const;
      return { ...state, contestants: state.contestants.map((one) => (one.id === state.encounter?.other ? { ...one, activity } : one)) };
    });
    const slips = met.map((state) => {
      expect(entriesOf(state, false).filter(({ use }) => use === 'door').map(({ label }) => label)).toEqual(['Slip away']);
      const choice = 0;
      const answer = answerEncounter({ ...reopen(state), isPickingDoor: true, choice }, state, press('Enter'), 0);
      const room = waysFrom(state, NO_VISITS)[choice]?.to as number;
      expect(answer).toEqual({ type: 'act', action: { type: 'slip-away', room } });
      return act(state, { type: 'slip-away', room }, rememberStart(state));
    });
    const away = slips.filter(({ after, events }) => !after.encounter && events.some((event) => event.type === 'encounter-over' && event.how === 'slipped-away'));
    expect(away.length).toBeGreaterThan(5);
    for (const { after, written, memory } of away) {
      expect(sceneOf(after).room).not.toBe(5);
      expect(written.screens).toEqual([]);
      expect(written.message).toMatch(/^You slip away to the .* without being seen\./);
      expect(written.message).not.toMatch(/footsteps|Stopping/i);
      expect(memory.run).toBeNull();
    }
    // Being noticed after all goes on with whoever is there.
    for (const { after, written, memory } of slips.filter(({ after }) => after.encounter)) {
      expect(sceneOf(after).room).toBe(5);
      expect(written.screens.at(-1)?.type).toBe('encounter');
      expect(memory.run).toBeNull();
    }
  });

  it('from several opponents says the same as from one, and remembers all of them', () => {
    const played: Played[] = [];
    for (const scenario of ['fight-two-each', 'fight-three-each'] as const) {
      for (const seed of SEEDS) {
        let state = moveInside(createGame(seed, { contestants: 12, scenario }));
        for (let i = 0; i < 6 && encounterView(state)?.stage === 'fight'; i++) {
          const entries = entriesOf(state, false);
          expect(entries.filter(({ use }) => use === 'door').map(({ label }) => label)).toEqual(['Run']);
          const one = act(state, { type: 'flee', room: waysFrom(state, NO_VISITS)[0]?.to as number }, rememberStart(state));
          played.push(one);
          state = one.after;
          if (typesOf(one).includes('changed-room')) break;
        }
      }
    }
    const ran = played.filter((one) => typesOf(one).includes('changed-room') && !one.after.encounter && playerOf(one.after).health > 0);
    expect(ran.length).toBeGreaterThan(5);
    for (const { before, after, events, written, memory } of ran) {
      const isHeard = events.some(({ type }) => type === 'heard-footsteps');
      expect(written.message?.startsWith(describeRunning(after, isHeard)), written.message ?? '').toBe(true);
      const foes = encounterView(before)?.fight?.people.filter(({ side }) => side === 'theirs').map(({ id }) => id) ?? [];
      expect(foes.length).toBeGreaterThan(0);
      expect([...(memory.run?.from ?? [])].sort()).toEqual([...foes].sort());
      expect(textOf(written)).not.toMatch(/You get away/);
    }
    expect(ran.some(({ memory }) => (memory.run?.from.length ?? 0) > 1)).toBe(true);
    const caughtByOne = played.filter((one) => typesOf(one).includes('changed-room') && one.events.some((event) => event.type === 'fight-started' && event.isSurprise));
    for (const { written } of caughtByOne) expect(textOf(written)).toMatch(/You only get as far as the /);
  });
});

/** Someone travels with the player, and both have gone on into the next room. */
function createCompany(seed: number): Played {
  const state = createGame(seed, { contestants: 12, scenario: 'hospital-companion' });
  return act(state, { type: 'go', room: sceneOf(state).doors[0] as number }, rememberStart(state));
}

describe('companions', () => {
  const { before, after } = createCompany(1);
  const mate = companionsView(after)[0]?.id as number;
  const sendTo = (state: GameState, room: number): GameState => ({
    ...state,
    contestants: state.contestants.map((one) => (one.id === mate && one.location ? { ...one, location: { ...one.location, room } } : one)),
  });

  it('are told of when the player would notice', () => {
    const behind = sendTo(after, 0);
    expect(describeCompany(before, after, true)).toMatch(/ keeps up\.$/);
    expect(describeCompany(before, after, false)).toBe('');
    expect(describeCompany(before, behind, true)).toMatch(/ falls behind\.$/);
    expect(describeCompany(behind, after, false)).toMatch(/ catches up\.$/);
    // Where they are by then is not something the player knows.
    expect(describeCompany(behind, sendTo(after, 3), true)).toBe('');
  });

  it('come up on the run, after the room and what was heard', () => {
    const run: OnTheRun = { isHeard: false, from: [] };
    const own: ContestantEvent[] = [{ type: 'changed-room', contestantId: after.playerId, room: 1 }];
    const { message } = writeStep(before, { type: 'go', room: 1 }, after, own, NO_VISITS, run);
    expect(message).toMatch(/^You reach the corridor\. You hear no footsteps\. Stopping costs time\. .* keeps up\.$/);
  });
});
